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
import type { Block, CodeBlock, CodeSpan, DocumentModel, Image, Inline, List, Marks, Table, TableCell } from "../model/types";
import type { Preset } from "../presets/types";

export interface HtmlOptions {
  measureText?: MeasureText;
  imageSizing?: ImageSizing;
  /** Adds styles that show the document as a sheet of paper in a browser; printing is unaffected. */
  screen?: boolean;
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
  }

  document(model: DocumentModel): string {
    const body = model.blocks.map((block) => this.block(block, undefined)).join("\n");
    const css = this.screen ? `${compileCss(this.preset)}\n\n${compileScreenCss(this.preset)}` : compileCss(this.preset);
    // No viewport tag: the text column has the paper's fixed width, so a phone shows the whole
    // sheet zoomed out to fit, as it would a PDF, instead of a corner of it at full size.
    const generator = this.screen ? `<meta name="generator" content="Z-Exporter">` : "";
    return [
      "<!doctype html>",
      `<html><head><meta charset="utf-8">${generator}<title>${escapeHtml(model.title)}</title>`,
      `<style>\n${css}\n</style></head>`,
      `<body><div class="wx-doc">\n${body}\n</div></body></html>`,
    ].join("\n");
  }

  private block(block: Block, list: ListGeometry | undefined): string {
    switch (block.kind) {
      case "heading":
        return `<h${block.level}>${this.inlines(block.content, this.bodyBox()) || ZERO_WIDTH_SPACE}</h${block.level}>`;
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
    return [
      `<div class="wx-codeblock" style="margin-left: ${pt(frame.indent)}; width: ${pt(frame.width)}">`,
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
      `<table class="wx-table" style="width: ${pt(total)}; margin-left: ${pt(frame.indent)}">`,
      `<colgroup>${widths.map((width) => `<col style="width: ${pt(width)}">`).join("")}</colgroup>`,
      `<thead>${row("th", block.header)}</thead>`,
      `<tbody>${block.rows.map((cells) => row("td", cells)).join("\n")}</tbody>`,
      "</table>",
      this.spacer(this.preset.table.spaceAfter),
    ].join("\n");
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
      if (href === undefined) {
        html += this.inline(inline, box, alone);
        index += 1;
        continue;
      }
      // Consecutive runs pointing at the same target share one link, as in the .docx.
      let runs = "";
      while (index < inlines.length) {
        const next = inlines[index]!;
        if (next.kind !== "text" || next.marks.href !== href) break;
        runs += this.text(next.text, next.marks);
        index += 1;
      }
      html += `<a class="wx-link" href="${escapeHtml(href)}">${runs}</a>`;
    }
    return html;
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
    const size = pictureSize(image, box, alone, this.imageSizing);
    if (!size || !image.data) return "";
    const src = `data:${MIME[image.data.type]};base64,${base64(image.data.bytes)}`;
    return `<img src="${src}" alt="${escapeHtml(image.alt)}" style="width: ${pt(size.width)}; height: ${pt(size.height)}">`;
  }
}

export function writeHtml(model: DocumentModel, preset: Preset, options: HtmlOptions = {}): string {
  return new HtmlWriter(preset, options).document(model);
}
