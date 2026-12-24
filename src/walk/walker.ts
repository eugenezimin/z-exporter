// Walks the HTML that Obsidian's MarkdownRenderer produced and builds the intermediate model.
// It decides what each element is from tags and classes; the preset later decides how it looks.

import { diagramImage, isDiagram } from "../images/drawio";
import { isBlockReference } from "../model/headings";
import type {
  Block,
  CellAlignment,
  CodeBlock,
  CodeSpan,
  HeadingLevel,
  Image,
  Inline,
  ListItem,
  Marks,
  SyntaxToken,
  Table,
  TableCell,
} from "../model/types";

/** Obsidian interface chrome that appears in rendered output but isn't note content. */
const IGNORED_CLASSES = [
  "collapse-indicator",
  "list-collapse-indicator",
  "heading-collapse-indicator",
  "copy-code-button",
  "frontmatter",
  "frontmatter-container",
  "metadata-container",
  "mod-header",
  "mod-footer",
  "edit-block-button",
];

const HEADING_TAGS: Record<string, HeadingLevel> = { H1: 1, H2: 2, H3: 3, H4: 4, H5: 5, H6: 6 };

const BLOCK_TAGS = new Set([
  "P",
  "UL",
  "OL",
  "DIV",
  "SECTION",
  "LI",
  "PRE",
  "HR",
  "TABLE",
  ...Object.keys(HEADING_TAGS),
]);

/**
 * Prism's token names folded into the kinds a preset colors. Null marks text that is code again,
 * such as an interpolation inside a template string; names not listed here, like punctuation and
 * operators, take the color of the token around them.
 */
const PRISM_TOKENS = new Map<string, SyntaxToken | null>([
  ["comment", "comment"],
  ["prolog", "comment"],
  ["doctype", "comment"],
  ["cdata", "comment"],
  ["keyword", "keyword"],
  ["atrule", "keyword"],
  ["rule", "keyword"],
  ["important", "keyword"],
  ["directive", "keyword"],
  ["macro", "keyword"],
  ["title", "keyword"],
  ["string", "string"],
  ["char", "string"],
  ["attr-value", "string"],
  ["regex", "string"],
  ["url", "string"],
  ["number", "number"],
  ["boolean", "number"],
  ["constant", "number"],
  ["symbol", "number"],
  ["entity", "number"],
  ["function", "function"],
  ["function-name", "function"],
  ["decorator", "function"],
  ["annotation", "function"],
  ["class-name", "type"],
  ["builtin", "type"],
  ["namespace", "type"],
  ["tag", "tag"],
  ["selector", "tag"],
  ["attr-name", "attribute"],
  ["property", "attribute"],
  ["key", "attribute"],
  ["variable", "variable"],
  ["parameter", "variable"],
  ["inserted", "inserted"],
  ["deleted", "deleted"],
  ["interpolation", null],
]);

/** CSS pixels to points. The render container is sized in points, so its pixels convert back exactly. */
const PX_TO_PT = 0.75;

function isIgnored(el: Element): boolean {
  return IGNORED_CLASSES.some((name) => el.classList.contains(name));
}

function isElement(node: Node): node is Element {
  return node.nodeType === 1;
}

/** A link part decoded from a Markdown link's URL encoding, or left as written when it isn't encoded. */
function decodeLinkPart(part: string): string {
  if (!part.includes("%")) return part;
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/**
 * Rewrites links that name the exported note itself, such as [[This note#Heading]], into the
 * "#Heading" form that [[#Heading]] renders as, so they navigate the export in the same way.
 * `isThisNote` says whether a link path, without its "#" part, resolves to the exported note.
 */
export function localizeSelfLinks(root: Element, isThisNote: (linkpath: string) => boolean): void {
  for (const a of Array.from(root.querySelectorAll("a.internal-link"))) {
    const target = (a.getAttribute("data-href") || a.getAttribute("href") || "").trim();
    const hash = target.indexOf("#");
    // A target starting with "#" already points into this note, and one without "#" names no heading.
    if (hash <= 0 || hash === target.length - 1) continue;
    if (!isThisNote(decodeLinkPart(target.slice(0, hash)))) continue;
    const subpath = decodeLinkPart(target.slice(hash));
    a.setAttribute("data-href", subpath);
    a.setAttribute("href", subpath);
  }
}

export function walkBlocks(root: Element): Block[] {
  const blocks: Block[] = [];
  // Loose inline content between blocks (for example text directly inside a list item) gathers here.
  let pending: Inline[] = [];
  const flush = () => {
    const content = trimInlines(pending);
    if (content.length > 0) blocks.push({ kind: "paragraph", content });
    pending = [];
  };

  for (const node of Array.from(root.childNodes)) {
    if (isElement(node) && isIgnored(node)) continue;
    if (isElement(node) && BLOCK_TAGS.has(node.tagName)) {
      flush();
      blocks.push(...walkBlock(node));
    } else {
      pending.push(...walkInline(node, {}));
    }
  }
  flush();
  return blocks;
}

function walkBlock(el: Element): Block[] {
  // A ```drawio code block arrives as a block; the diagram is a paragraph holding its picture.
  if (isDiagram(el)) return [{ kind: "paragraph", content: [diagramImage(el)] }];
  const level = HEADING_TAGS[el.tagName];
  if (level !== undefined) {
    return [{ kind: "heading", level, content: trimInlines(walkInlineChildren(el, {})) }];
  }
  switch (el.tagName) {
    case "P": {
      const content = trimInlines(walkInlineChildren(el, {}));
      return content.length > 0 ? [{ kind: "paragraph", content }] : [];
    }
    case "UL":
    case "OL":
      return [walkList(el)];
    case "PRE":
      return [walkCode(el)];
    case "HR":
      return [{ kind: "rule" }];
    case "TABLE":
      return [walkTable(el)];
    default:
      // Obsidian wraps sections in divs such as `.el-p`; their children carry the content.
      return walkBlocks(el);
  }
}

function walkList(el: Element): Block {
  const ordered = el.tagName === "OL";
  const startAttr = Number.parseInt(el.getAttribute("start") ?? "1", 10);
  const items: ListItem[] = Array.from(el.children)
    .filter((child) => child.tagName === "LI")
    .map((li) => ({ blocks: walkBlocks(li) }));
  return { kind: "list", ordered, start: Number.isNaN(startAttr) ? 1 : startAttr, items };
}

function walkCode(pre: Element): CodeBlock {
  // Prism's token spans and Obsidian's copy button live inside <pre>; only the <code> text matters.
  const code = pre.querySelector("code") ?? pre;
  const language = /(?:^|\s)language-(\S+)/.exec(code.className)?.[1] ?? "";
  const lines: CodeSpan[][] = [[]];
  walkCodeText(code, undefined, lines);
  if (lines.length > 1 && lines.at(-1)!.length === 0) lines.pop();
  return { kind: "code", language, lines };
}

/**
 * Appends the text under `node` to `lines`, starting a new line at every newline. Each piece of
 * text carries the token of the innermost Prism span around it that names one.
 */
function walkCodeText(node: Node, token: SyntaxToken | undefined, lines: CodeSpan[][]): void {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === 3) {
      (child.textContent ?? "")
        .replace(/\t/g, "    ")
        .split("\n")
        .forEach((text, index) => {
          if (index > 0) lines.push([]);
          if (text !== "") appendCodeSpan(lines.at(-1)!, token ? { text, token } : { text });
        });
    } else if (isElement(child) && !isIgnored(child)) {
      walkCodeText(child, prismToken(child, token), lines);
    }
  }
}

/** The token a Prism span names, or the enclosing token when it names none or isn't a Prism span. */
function prismToken(el: Element, enclosing: SyntaxToken | undefined): SyntaxToken | undefined {
  if (!el.classList.contains("token")) return enclosing;
  for (const name of Array.from(el.classList)) {
    if (PRISM_TOKENS.has(name)) return PRISM_TOKENS.get(name) ?? undefined;
  }
  return enclosing;
}

/** Adds a span to a line, joining it to the previous span when both look the same. */
function appendCodeSpan(line: CodeSpan[], span: CodeSpan): void {
  const previous = line.at(-1);
  if (previous && previous.token === span.token) previous.text += span.text;
  else line.push(span);
}

function walkTable(table: Element): Table {
  const rows = Array.from(table.querySelectorAll("tr")).filter((tr) => tr.closest("table") === table);
  const [headerRow, ...bodyRows] = rows;
  const headerCells = headerRow ? cellsOf(headerRow) : [];
  const align = headerCells.map(cellAlignment);
  const widths = headerCells.map((cell) => cell.getBoundingClientRect().width * PX_TO_PT);
  return {
    kind: "table",
    align,
    columnWidths: widths.length > 0 && widths.every((width) => width > 0) ? widths : [],
    header: headerCells.map(walkCell),
    rows: bodyRows.map((row) => cellsOf(row).map(walkCell)),
  };
}

function cellsOf(row: Element): Element[] {
  return Array.from(row.children).filter((cell) => cell.tagName === "TH" || cell.tagName === "TD");
}

function walkCell(cell: Element): TableCell {
  return { content: trimInlines(walkInlineChildren(cell, {})) };
}

function cellAlignment(cell: Element): CellAlignment | undefined {
  const value = ((cell as HTMLElement).style?.textAlign || cell.getAttribute("align") || "").toLowerCase();
  return value === "left" || value === "center" || value === "right" ? value : undefined;
}

function walkImage(img: HTMLImageElement): Image[] {
  const src = img.currentSrc || img.getAttribute("src") || "";
  if (src === "") return [];
  const rect = img.getBoundingClientRect();
  const width = rect.width || img.naturalWidth || Number(img.getAttribute("width")) || 0;
  const height = rect.height || img.naturalHeight || Number(img.getAttribute("height")) || 0;
  // Obsidian turns a size in the link, such as |300 or |300x200, into a width attribute.
  const sized = img.hasAttribute("width");
  return [{ kind: "image", src, alt: img.alt ?? "", width: width * PX_TO_PT, height: height * PX_TO_PT, sized }];
}

function walkInlineChildren(el: Element, marks: Marks): Inline[] {
  return Array.from(el.childNodes).flatMap((child) => walkInline(child, marks));
}

function walkInline(node: Node, marks: Marks): Inline[] {
  if (node.nodeType === 3) {
    const text = (node.textContent ?? "").replace(/\s+/g, " ");
    return text === "" ? [] : [{ kind: "text", text, marks }];
  }
  if (!isElement(node) || isIgnored(node)) return [];
  // The diagram's SVG is the picture; the plugin's page switcher and other controls aren't content.
  if (isDiagram(node)) return [diagramImage(node)];

  switch (node.tagName) {
    case "BR":
      return [{ kind: "break" }];
    case "STRONG":
    case "B":
      return walkInlineChildren(node, { ...marks, bold: true });
    case "EM":
    case "I":
      return walkInlineChildren(node, { ...marks, italic: true });
    case "DEL":
    case "S":
      return walkInlineChildren(node, { ...marks, strike: true });
    case "MARK":
      return walkInlineChildren(node, { ...marks, highlight: true });
    case "CODE":
      // Inline code keeps its spaces exactly, so it bypasses whitespace collapsing.
      return [{ kind: "text", text: node.textContent ?? "", marks: { ...marks, code: true } }];
    case "A":
      return walkInlineChildren(node, linkMarks(node, marks));
    case "IMG":
      return walkImage(node as HTMLImageElement);
    case "INPUT":
    case "SCRIPT":
    case "STYLE":
    case "svg":
      return [];
    default:
      return walkInlineChildren(node, marks);
  }
}

function linkMarks(a: Element, marks: Marks): Marks {
  if (a.classList.contains("internal-link")) {
    const target = (a.getAttribute("data-href") || a.getAttribute("href") || "").trim();
    // Links to a heading of this note can navigate every export; links to other notes can't, and
    // neither can block references, since the exported document doesn't mark its blocks.
    return target.startsWith("#") && !isBlockReference(target)
      ? { ...marks, internalLink: true, href: target }
      : { ...marks, internalLink: true };
  }
  // Tags and footnotes are anchors Obsidian styles as links, but their targets are Obsidian's own.
  if (a.classList.contains("tag") || a.classList.contains("footnote-link")) return marks;
  const href = (a.getAttribute("href") || a.getAttribute("data-href") || "").trim();
  // Keep every external target a reader can follow, including mailto:, tel:, file: and app URIs.
  if (href === "" || isDroppedHref(href)) return marks;
  return { ...marks, href };
}

/**
 * Schemes whose links become plain text. Scripts and inline documents can't be followed from the
 * exported files, and obsidian: links only open the author's own vault.
 */
const DROPPED_SCHEMES = ["javascript:", "vbscript:", "data:", "obsidian:"];

function isDroppedHref(href: string): boolean {
  const scheme = Array.from(href, (char) => (char.charCodeAt(0) <= 0x20 ? "" : char)).join("").toLowerCase();
  return DROPPED_SCHEMES.some((dropped) => scheme.startsWith(dropped));
}

/**
 * Applies HTML whitespace rules at block level. Leading and trailing spaces are removed, runs of
 * spaces across adjacent text nodes collapse into one, and spaces around line breaks disappear.
 */
function trimInlines(inlines: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (const inline of inlines) {
    if (inline.kind === "break") {
      trimTrailing(out);
      out.push(inline);
      continue;
    }
    if (inline.kind === "image") {
      out.push(inline);
      continue;
    }
    let text = inline.text;
    const previous = out.at(-1);
    const atLineStart = previous === undefined || previous.kind === "break";
    const afterSpace = previous?.kind === "text" && !previous.marks.code && previous.text.endsWith(" ");
    if (!inline.marks.code && (atLineStart || afterSpace)) text = text.replace(/^ /, "");
    if (text === "") continue;
    if (previous?.kind === "text" && sameMarks(previous.marks, inline.marks)) {
      previous.text += text;
    } else {
      out.push({ ...inline, text });
    }
  }
  trimTrailing(out);
  return out;
}

function trimTrailing(out: Inline[]): void {
  const last = out.at(-1);
  if (last?.kind !== "text" || last.marks.code) return;
  last.text = last.text.replace(/ $/, "");
  if (last.text === "") {
    out.pop();
    trimTrailing(out);
  }
}

function sameMarks(a: Marks, b: Marks): boolean {
  const keys: (keyof Marks)[] = ["bold", "italic", "strike", "code", "highlight", "href", "internalLink"];
  return keys.every((key) => (a[key] ?? false) === (b[key] ?? false));
}

