// Writes the intermediate model as a standalone HTML page styled by the CSS compiled from a
// preset. It mirrors docx/writer.ts block for block and takes every size from the shared layout
// code, so the PDF printed from this page matches the .docx, and the same page, with screen
// styles added, is what an HTML export saves.

import { compileCss, compileScreenCss, pt, syntaxClass } from "../compile/css";
import { estimateTextWidth, type MeasureText } from "../compile/measure";
import { textWidthPoints } from "../compile/word";
import { listGeometry, listMarkers, listTextStart, type ListGeometry } from "../layout/lists";
import { pictureHeightLimit, pictureSize, picturesOnly, type ImageSizing, type PictureBox } from "../layout/pictures";
import { columnWidths } from "../layout/tables";
import { findHeading, headingSlug, headingText } from "../model/headings";
import type { Block, CodeBlock, CodeSpan, DocumentModel, Image, Inline, List, Marks, Table, TableCell } from "../model/types";
import type { Preset } from "../presets/types";

export interface HtmlOptions {
  measureText?: MeasureText;
  imageSizing?: ImageSizing;
  /** Adds styles that show the document as a sheet of paper in a browser; printing is unaffected. */
  screen?: boolean;
  /**
   * Lays the document out on the preset's page (the default). Without it the page is a plain web
   * page that fills the browser window, with no paper size, margins or page breaks, and only the
   * widths a note sets itself, such as a picture's, stay fixed.
   */
  paged?: boolean;
  /** Prints the preset's page numbers from CSS (the default); see compileCss. */
  pageNumbers?: boolean;
}

/** An empty line still takes its full height in Word, so empty HTML lines get an invisible character. */
const ZERO_WIDTH_SPACE = "​";

const MIME: Record<NonNullable<Image["data"]>["type"], string> = {
  png: "image/png",
  jpg: "image/jpeg",
  gif: "image/gif",
  bmp: "image/bmp",
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]!);
}

function base64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64");
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

class HtmlWriter {
  private readonly textWidth: number;
  private readonly pictureHeight: number;
  private readonly cellPictureHeight: number;
  private readonly measureText: MeasureText;
  private readonly imageSizing: ImageSizing;
  private readonly screen: boolean;
  private readonly paged: boolean;
  private readonly pageNumbers: boolean;
  private readonly headings: { level: number; title: string; id: string }[] = [];
  private readonly headingIds = new Map<Block, string>();
  private readonly usedHeadingIds = new Set<string>();

  constructor(
    private readonly preset: Preset,
    options: HtmlOptions,
  ) {
    this.textWidth = textWidthPoints(preset);
    this.pictureHeight = pictureHeightLimit(preset);
    this.cellPictureHeight = pictureHeightLimit(preset, true);
    this.measureText = options.measureText ?? estimateTextWidth;
    this.imageSizing = options.imageSizing ?? "full";
    this.screen = options.screen ?? false;
    this.paged = options.paged ?? true;
    this.pageNumbers = options.pageNumbers ?? true;
  }

  document(model: DocumentModel): string {
    this.headings.length = 0;
    this.headingIds.clear();
    this.usedHeadingIds.clear();
    this.collectHeadings(model.blocks);
    const body = model.blocks.map((block) => this.block(block, undefined)).join("\n");
    const css = compileCss(this.preset, { paged: this.paged, pageNumbers: this.pageNumbers });
    const sheet = this.screen && this.paged ? `\n\n${compileScreenCss(this.preset)}` : "";
    const generator = this.screen ? `<meta name="generator" content="Z-Exporter">` : "";
    // A paged document keeps the paper's width, so without a viewport tag a phone shows the whole
    // sheet zoomed out to fit, as it would a PDF; an unpaged one fits the phone's own width.
    const viewport = this.paged ? "" : `<meta name="viewport" content="width=device-width, initial-scale=1">`;
    return [
      "<!doctype html>",
      `<html><head><meta charset="utf-8">${viewport}${generator}<title>${escapeHtml(model.title)}</title>`,
      `<style>\n${css}${sheet}\n</style></head>`,
      `<body><div class="wx-doc">\n${body}\n</div></body></html>`,
    ].join("\n");
  }

  /** Gives every heading an id before inlines are written, since a link may precede its heading. */
  private collectHeadings(blocks: readonly Block[]): void {
    for (const block of blocks) {
      if (block.kind === "heading") {
        const title = headingText(block.content);
        const base = headingSlug(title);
        let id = base;
        let suffix = 1;
        while (this.usedHeadingIds.has(id)) id = `${base}-${suffix++}`;
        this.usedHeadingIds.add(id);
        this.headingIds.set(block, id);
        this.headings.push({ level: block.level, title, id });
      } else if (block.kind === "list") {
        for (const item of block.items) this.collectHeadings(item.blocks);
      }
    }
  }

  private block(block: Block, list: ListGeometry | undefined): string {
    switch (block.kind) {
      case "heading": {
        const id = this.headingIds.get(block);
        const anchor = id ? ` id="${escapeHtml(id)}"` : "";
        return `<h${block.level}${anchor}>${this.inlines(block.content, this.bodyBox()) || ZERO_WIDTH_SPACE}</h${block.level}>`;
      }
      case "paragraph":
        return this.paragraph(block.content, list);
      case "list":
        return this.list(block, list);
      case "code":
        return this.code(block, list);
      case "rule":
        return `<div class="wx-rule"><div></div></div>`;
      case "table":
        return this.table(block, list);
    }
  }

  private paragraph(content: Inline[], list: ListGeometry | undefined, marker?: { text: string; geometry: ListGeometry }): string {
    const indent = list ? listTextStart(list) : 0;
    const classes = [list ? "wx-li" : "", picturesOnly(content) && this.preset.image.align === "center" ? "wx-center" : ""]
      .filter(Boolean)
      .join(" ");
    const style = list ? ` style="padding-left: ${pt(indent)}"` : "";
    const markerHtml = marker
      ? `<span class="wx-marker" style="left: ${pt(marker.geometry.markerStart)}; width: ${pt(marker.geometry.markerBox)}">${escapeHtml(marker.text)}</span>`
      : "";
    const inner = this.inlines(content, this.bodyBox(indent));
    return `<p${classes ? ` class="${classes}"` : ""}${style}>${markerHtml}${inner || ZERO_WIDTH_SPACE}</p>`;
  }

  private list(list: List, parent: ListGeometry | undefined): string {
    const depth = parent ? parent.depth + 1 : 0;
    const { body, fonts, lists } = this.preset;
    const markers = listMarkers(this.preset, list.ordered, list.start, list.items.length, depth);
    const widest = Math.max(...markers.map((marker) => this.measureText(marker, fonts.body, body.size)));
    const geometry = listGeometry(this.preset, widest, parent);
    const bullet = lists.bullets[geometry.depth % lists.bullets.length] ?? "•";

    return list.items
      .map((item, index) => {
        const [first, ...rest] = item.blocks;
        const text = list.ordered ? `${list.start + index}.` : bullet;
        const head = this.paragraph(first?.kind === "paragraph" ? first.content : [], geometry, { text, geometry });
        const remaining = first?.kind === "paragraph" ? rest : item.blocks;
        return [head, ...remaining.map((block) => this.block(block, geometry))].join("\n");
      })
      .join("\n");
  }

  private frame(list: ListGeometry | undefined): { indent: number; width: number } {
    const indent = list ? listTextStart(list) : 0;
    return { indent, width: this.textWidth - indent };
  }

  private spacer(points: number): string {
    return `<div class="wx-spacer" style="height: ${pt(Math.max(points, 1))}"></div>`;
  }

  private code(block: CodeBlock, list: ListGeometry | undefined): string {
    const frame = this.frame(list);
    const span = ({ text, token }: CodeSpan) =>
      token ? `<span class="${syntaxClass(token)}">${escapeHtml(text)}</span>` : escapeHtml(text);
    const lines = block.lines.map((spans) => `<div class="wx-codeline">${spans.map(span).join("") || ZERO_WIDTH_SPACE}</div>`);
    const width = this.paged ? `; width: ${pt(frame.width)}` : "";
    return [
      `<div class="wx-codeblock" style="margin-left: ${pt(frame.indent)}${width}">`,
      ...lines,
      "</div>",
      this.spacer(this.preset.codeBlock.spaceAfter),
    ].join("\n");
  }

  private table(block: Table, list: ListGeometry | undefined): string {
    const frame = this.frame(list);
    const widths = columnWidths(block, frame.width, this.preset);
    const total = widths.reduce((sum, width) => sum + width, 0);
    const padding = this.preset.table.cellPadding[1];
    const cell = (tag: "th" | "td", cells: TableCell[], column: number, width: number) => {
      const align = block.align[column];
      const style = align ? ` style="text-align: ${align}"` : "";
      const inner = this.inlines(cells[column]?.content ?? [], { width: width - 2 * padding, height: this.cellPictureHeight });
      return `<${tag}${style}>${inner || ZERO_WIDTH_SPACE}</${tag}>`;
    };
    const row = (tag: "th" | "td", cells: TableCell[]) =>
      `<tr>${widths.map((width, column) => cell(tag, cells, column, width)).join("")}</tr>`;
    return [
      ...this.tableFrame(widths, total, frame.indent),
      `<thead>${row("th", block.header)}</thead>`,
      `<tbody>${block.rows.map((cells) => row("td", cells)).join("\n")}</tbody>`,
      "</table>",
      this.spacer(this.preset.table.spaceAfter),
    ].join("\n");
  }

  /**
   * The opening tag and column widths of a table. On a page they come from the shared layout, as
   * in the .docx. Off the page, a full-width table spans what the window leaves it, with columns
   * in the same proportions, and any other table lets the browser size it to its content.
   */
  private tableFrame(widths: number[], total: number, indent: number): string[] {
    if (this.paged) {
      return [
        `<table class="wx-table" style="width: ${pt(total)}; margin-left: ${pt(indent)}">`,
        `<colgroup>${widths.map((width) => `<col style="width: ${pt(width)}">`).join("")}</colgroup>`,
      ];
    }
    const margin = indent > 0 ? ` style="margin-left: ${pt(indent)}"` : "";
    if (this.preset.table.width !== "full") return [`<table class="wx-table"${margin}>`];
    const width = indent > 0 ? `calc(100% - ${pt(indent)})` : "100%";
    const percent = (part: number) => `${Number(((part / total) * 100).toFixed(3))}%`;
    return [
      `<table class="wx-table" style="width: ${width}${indent > 0 ? `; margin-left: ${pt(indent)}` : ""}">`,
      `<colgroup>${widths.map((column) => `<col style="width: ${percent(column)}">`).join("")}</colgroup>`,
    ];
  }

  private bodyBox(indent = 0): PictureBox {
    return { width: this.textWidth - indent, height: this.pictureHeight };
  }

  private inlines(inlines: Inline[], box: PictureBox): string {
    const alone = picturesOnly(inlines);
    let html = "";
    let index = 0;
    while (index < inlines.length) {
      const inline = inlines[index]!;
      const href = inline.kind === "text" ? inline.marks.href : undefined;
      if (inline.kind !== "text" || href === undefined) {
        html += this.inline(inline, box, alone);
        index += 1;
        continue;
      }
      const internalLink = Boolean(inline.marks.internalLink);
      const internal = internalLink || href.startsWith("#");
      const target = internal ? this.anchorTarget(href) : href;
      // Consecutive runs pointing at the same target share one link, as in the .docx.
      let runs = "";
      while (index < inlines.length) {
        const next = inlines[index]!;
        if (next.kind !== "text" || next.marks.href !== href || Boolean(next.marks.internalLink) !== internalLink) break;
        runs += this.text(next.text, internal ? { ...next.marks, internalLink: undefined } : next.marks);
        index += 1;
      }
      if (target !== undefined) html += `<a class="wx-link" href="${escapeHtml(target)}">${runs}</a>`;
      else if (internal) html += `<span class="wx-internal">${runs}</span>`;
      else html += runs;
    }
    return html;
  }

  /** The fragment of a heading link in this page, or undefined when the heading isn't here. */
  private anchorTarget(href: string): string | undefined {
    if (!href.startsWith("#")) return undefined;
    const heading = findHeading(this.headings, href.slice(1));
    return heading ? `#${heading.id}` : undefined;
  }

  private inline(inline: Inline, box: PictureBox, alone: boolean): string {
    switch (inline.kind) {
      case "break":
        return "<br>";
      case "image":
        return this.picture(inline, box, alone);
      case "text":
        return this.text(inline.text, inline.marks);
    }
  }

  private text(text: string, marks: Marks): string {
    let html = escapeHtml(text);
    if (marks.code) html = `<code class="wx-code">${html}</code>`;
    if (marks.highlight) html = `<mark>${html}</mark>`;
    if (marks.strike) html = `<s>${html}</s>`;
    if (marks.italic) html = `<em>${html}</em>`;
    if (marks.bold) html = `<strong>${html}</strong>`;
    if (marks.internalLink) html = `<span class="wx-internal">${html}</span>`;
    return html;
  }

  private picture(image: Image, box: PictureBox, alone: boolean): string {
    if (!this.paged) return this.unpagedPicture(image, alone);
    const size = pictureSize(image, box, alone, this.imageSizing);
    if (!size || !image.data) return "";
    return `<img src="${this.source(image.data)}" alt="${escapeHtml(image.alt)}" style="width: ${pt(size.width)}; height: ${pt(size.height)}">`;
  }

  /**
   * Off the page, a picture alone in its paragraph spans the window's width when sizing is "full"
   * and the note set no size; any other keeps its size and only shrinks, with its proportions,
   * when the window is narrower (see compileCss).
   */
  private unpagedPicture(image: Image, alone: boolean): string {
    if (!image.data || image.width <= 0 || image.height <= 0) return "";
    const fill = alone && !image.sized && this.imageSizing === "full";
    return `<img src="${this.source(image.data)}" alt="${escapeHtml(image.alt)}" style="width: ${fill ? "100%" : pt(image.width)}">`;
  }

  private source(data: NonNullable<Image["data"]>): string {
    return `data:${MIME[data.type]};base64,${base64(data.bytes)}`;
  }
}

export function writeHtml(model: DocumentModel, preset: Preset, options: HtmlOptions = {}): string {
  return new HtmlWriter(preset, options).document(model);
}
