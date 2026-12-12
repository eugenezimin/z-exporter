// Walks the HTML that Obsidian's MarkdownRenderer produced and builds the intermediate model.
// It decides what each element is from tags and classes; the preset later decides how it looks.

import type { Block, HeadingLevel, Inline, ListItem, Marks } from "../model/types";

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

const BLOCK_TAGS = new Set(["P", "UL", "OL", "DIV", "SECTION", "LI", ...Object.keys(HEADING_TAGS)]);

function isIgnored(el: Element): boolean {
  return IGNORED_CLASSES.some((name) => el.classList.contains(name));
}

function isElement(node: Node): node is Element {
  return node.nodeType === 1;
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

function walkInlineChildren(el: Element, marks: Marks): Inline[] {
  return Array.from(el.childNodes).flatMap((child) => walkInline(child, marks));
}

function walkInline(node: Node, marks: Marks): Inline[] {
  if (node.nodeType === 3) {
    const text = (node.textContent ?? "").replace(/\s+/g, " ");
    return text === "" ? [] : [{ kind: "text", text, marks }];
  }
  if (!isElement(node) || isIgnored(node)) return [];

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
  if (a.classList.contains("internal-link")) return { ...marks, internalLink: true };
  const href = a.getAttribute("href") ?? "";
  return /^(https?|mailto):/i.test(href) ? { ...marks, href } : marks;
}

/**
 * Applies HTML whitespace rules at block level. Leading and trailing spaces are removed, runs of
 * spaces across adjacent text nodes collapse into one, and spaces around line breaks disappear.
 */
export function trimInlines(inlines: Inline[]): Inline[] {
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

