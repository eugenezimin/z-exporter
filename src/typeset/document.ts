// Lays out a whole document into pages. Each block becomes rows with the spacing, indents, borders
// and shading the Word writer gives the same block, measured with the same shared layout code, and
// the paginator then pours the rows into pages.

import { pageSizePoints, textWidthPoints } from "../compile/word";
import { listGeometry, listMarkers, listTextStart, type ListGeometry } from "../layout/lists";
import { pageNumberDistance, pageNumberLineHeight, pageNumberPlace, pageNumberText } from "../layout/page-numbers";
import { pictureHeightLimit, pictureSize, picturesOnly, type ImageSizing } from "../layout/pictures";
import { columnWidths } from "../layout/tables";
import { headingText } from "../model/headings";
import type { Block, CodeBlock, DocumentModel, HeadingLevel, Inline, List, Table, TableCell } from "../model/types";
import { resolveColor } from "../presets/colors";
import type { Preset } from "../presets/types";
import { styleInlines, type BaseStyle } from "./inline-style";
import { paginate, type FlowBlock, type Page, type PageItem, type Row } from "./paginate";
import { layoutParagraph, type Strut } from "./paragraph";
import type { Alignment, BaselineRule, FontSource, Line, StyledInline } from "./types";

export interface DocumentLayoutOptions {
  imageSizing: ImageSizing;
  baseline?: BaselineRule;
  /** Drop a block's space before when it starts a page. */
  suppressSpaceBeforeAtTop?: boolean;
}

export interface LaidOutDocument {
  width: number;
  height: number;
  pages: Page[];
}

const EMPTY_ROW = (height: number): Row => ({ height, draw: () => [] });

/**
 * Rows for laid-out lines. A list item's first line also draws its marker, and a heading's first
 * line marks where the heading starts.
 */
function lineRows(lines: Line[], marker?: { line: Line; offset: number }, bookmark?: { level: number; title: string }): Row[] {
  return lines.map((line, index) => ({
    height: line.height,
    draw: (x, y): PageItem[] => {
      const items: PageItem[] = [{ kind: "line", x, y, line }];
      if (index === 0 && bookmark) items.push({ kind: "bookmark", ...bookmark, x, y });
      if (index === 0 && marker) {
        // The marker shares the first line's baseline.
        items.push({ kind: "line", x: x - marker.offset, y: y + line.baseline - marker.line.baseline, line: marker.line });
      }
      return items;
    },
  }));
}

class DocumentLayout {
  private readonly frameLeft: number;
  private readonly textWidth: number;
  private readonly pictureHeight: number;
  private readonly cellPictureHeight: number;
  private readonly blocks: FlowBlock[] = [];

  constructor(
    private readonly preset: Preset,
    private readonly fonts: FontSource,
    private readonly options: DocumentLayoutOptions,
  ) {
    this.frameLeft = preset.page.margins[3];
    this.textWidth = textWidthPoints(preset);
    this.pictureHeight = pictureHeightLimit(preset);
    this.cellPictureHeight = pictureHeightLimit(preset, true);
  }

  layout(model: DocumentModel): LaidOutDocument {
    for (const block of model.blocks) this.block(block, undefined);
    const page = pageSizePoints(this.preset);
    const [top, , bottom] = this.preset.page.margins;
    const pages = paginate(this.blocks, { top, bottom: page.height - bottom }, {
      suppressSpaceBeforeAtTop: this.options.suppressSpaceBeforeAtTop ?? true,
    });
    this.numberPages(pages, page.height);
    return { width: page.width, height: page.height, pages };
  }

  /** Writes each page's number in the margin the preset puts it in, once the number of pages is known. */
  private numberPages(pages: Page[], pageHeight: number): void {
    const { pageNumbers, fonts } = this.preset;
    const place = pageNumberPlace(pageNumbers.position);
    if (!place) return;
    const base: BaseStyle = { family: fonts.body, bold: false, italic: false, size: pageNumbers.size, color: this.color(pageNumbers.color) };
    const lineHeight = pageNumberLineHeight(this.preset);
    const distance = pageNumberDistance(this.preset, place.edge);
    pages.forEach((page, index) => {
      const text = pageNumberText(pageNumbers.format, index + 1, pages.length);
      const lines = this.lines([{ kind: "text", text, marks: {} }], base, this.textWidth, lineHeight, place.align);
      // A number too long for one line wraps away from the paper's edge, as in Word.
      const height = lines.reduce((sum, line) => sum + line.height, 0);
      let y = place.edge === "top" ? distance : pageHeight - distance - height;
      for (const line of lines) {
        page.items.push({ kind: "line", x: this.frameLeft, y, line });
        y += line.height;
      }
    });
  }

  private color(ref: string): string {
    return resolveColor(this.preset, ref);
  }

  private strut(base: BaseStyle): Strut {
    const { font } = this.fonts.face(base.family, base.bold, base.italic);
    return { ascent: (font.ascender * base.size) / font.unitsPerEm, descent: (-font.descender * base.size) / font.unitsPerEm };
  }

  private bodyBase(): BaseStyle {
    const { body, fonts } = this.preset;
    return { family: fonts.body, bold: false, italic: false, size: body.size, color: this.color("text") };
  }

  private lines(
    content: Inline[],
    base: BaseStyle,
    width: number,
    lineHeight: number,
    align: Alignment,
    pictureHeight = this.pictureHeight,
  ): Line[] {
    const box = { width, height: pictureHeight };
    const styled = styleInlines(content, base, this.preset, (image, alone) => pictureSize(image, box, alone, this.options.imageSizing));
    return this.styledLines(styled, base, width, lineHeight, align);
  }

  private styledLines(styled: StyledInline[], base: BaseStyle, width: number, lineHeight: number, align: Alignment): Line[] {
    return layoutParagraph(styled, { width, lineHeight, align, baseline: this.options.baseline }, this.fonts, this.strut(base));
  }

  private block(block: Block, list: ListGeometry | undefined): void {
    switch (block.kind) {
      case "heading":
        return this.heading(block.level, block.content);
      case "paragraph":
        return this.paragraph(block.content, list);
      case "list":
        return this.list(block, list);
      case "code":
        return this.code(block, list);
      case "rule":
        return this.rule(list);
      case "table":
        return this.table(block, list);
    }
  }

  private heading(level: HeadingLevel, content: Inline[]): void {
    const style = this.preset.headings[`h${level}`];
    const base: BaseStyle = {
      family: this.preset.fonts[style.font ?? "heading"],
      bold: style.bold,
      italic: style.italic ?? false,
      size: style.size,
      color: this.color(style.color ?? "text"),
    };
    const lines = this.lines(content, base, this.textWidth, style.size * (style.lineHeight ?? this.preset.body.lineHeight), "left");
    const title = headingText(content);
    this.blocks.push({
      rows: lineRows(lines, undefined, title ? { level, title } : undefined),
      x: this.frameLeft,
      spaceBefore: style.spaceBefore,
      spaceAfter: style.spaceAfter,
      keepWithNext: true,
      minRowsAtBreak: 2,
    });
  }

  private paragraphAlign(content: Inline[]): Alignment {
    if (picturesOnly(content) && this.preset.image.align === "center") return "center";
    return this.preset.body.align === "justify" ? "justify" : "left";
  }

  private paragraph(content: Inline[], list: ListGeometry | undefined, marker?: string): void {
    const { body, lists } = this.preset;
    const indent = list ? listTextStart(list) : 0;
    const base = this.bodyBase();
    const lines = this.lines(content, base, this.textWidth - indent, body.size * body.lineHeight, this.paragraphAlign(content));
    let markerLine: { line: Line; offset: number } | undefined;
    if (marker && list) {
      const [line] = layoutParagraph(
        [{ kind: "text", text: marker, style: { ...base } }],
        { width: list.markerBox, lineHeight: body.size * body.lineHeight, align: "left", baseline: this.options.baseline },
        this.fonts,
        this.strut(base),
      );
      markerLine = { line: line!, offset: list.markerBox };
    }
    this.blocks.push({
      rows: lineRows(lines, markerLine),
      x: this.frameLeft + indent,
      spaceBefore: list ? 0 : body.spaceBefore,
      spaceAfter: list ? lists.itemSpacing : body.spaceAfter,
      minRowsAtBreak: 2,
    });
  }

  private measure(text: string, base: BaseStyle): number {
    const { font } = this.fonts.face(base.family, base.bold, base.italic);
    let units = 0;
    for (const char of text) units += font.advance(font.glyphFor(char.codePointAt(0)!));
    return (units * base.size) / font.unitsPerEm;
  }

  private list(list: List, parent: ListGeometry | undefined): void {
    const depth = parent ? parent.depth + 1 : 0;
    const base = this.bodyBase();
    const markers = listMarkers(this.preset, list.ordered, list.start, list.items.length, depth);
    const widest = Math.max(...markers.map((marker) => this.measure(marker, base)));
    const geometry = listGeometry(this.preset, widest, parent);
    const { bullets } = this.preset.lists;
    list.items.forEach((item, index) => {
      const [first, ...rest] = item.blocks;
      const marker = list.ordered ? `${list.start + index}.` : (bullets[geometry.depth % bullets.length] ?? "•");
      this.paragraph(first?.kind === "paragraph" ? first.content : [], geometry, marker);
      for (const block of first?.kind === "paragraph" ? rest : item.blocks) this.block(block, geometry);
    });
  }

  private spacer(height: number): void {
    this.blocks.push({ rows: [EMPTY_ROW(Math.max(height, 1))], x: this.frameLeft, spaceBefore: 0, spaceAfter: 0 });
  }

  private code(block: CodeBlock, list: ListGeometry | undefined): void {
    const { codeBlock, fonts } = this.preset;
    const indent = list ? listTextStart(list) : 0;
    const width = this.textWidth - indent;
    const [padY, padX] = codeBlock.padding;
    const base: BaseStyle = { family: fonts.mono, bold: false, italic: false, size: codeBlock.size, color: this.color(codeBlock.color) };
    const lineHeight = codeBlock.size * codeBlock.lineHeight;
    const lines = block.lines.flatMap((spans) =>
      this.styledLines(
        spans.map(({ text, token }) => ({
          kind: "text",
          text,
          style: { ...base, color: token ? this.color(codeBlock.syntax[token]) : base.color },
        })),
        base,
        width - 2 * padX,
        lineHeight,
        "left",
      ),
    );
    const background = this.color(codeBlock.background);
    const border = { width: codeBlock.borderWidth, color: this.color(codeBlock.border) };

    const box = (boxLines: Line[]): Row => {
      const content = boxLines.reduce((sum, line) => sum + line.height, 0);
      return {
        height: content + 2 * padY,
        draw: (x, y) => {
          const height = content + 2 * padY;
          const items: PageItem[] = [{ kind: "rect", x, y, width, height, color: background }];
          let top = y + padY;
          for (const line of boxLines) {
            items.push({ kind: "line", x: x + padX, y: top, line });
            top += line.height;
          }
          items.push(...boxBorders(x, y, width, height, border));
          return items;
        },
        // A box that continues on the next page is closed on both sides of the break.
        split: (available) => {
          let fit = 0;
          let used = 2 * padY;
          while (fit < boxLines.length && used + boxLines[fit]!.height <= available) used += boxLines[fit++]!.height;
          if (fit === 0 || fit === boxLines.length) return undefined;
          return [box(boxLines.slice(0, fit)), box(boxLines.slice(fit))];
        },
      };
    };
    this.blocks.push({ rows: [box(lines)], x: this.frameLeft + indent, spaceBefore: 0, spaceAfter: 0 });
    this.spacer(codeBlock.spaceAfter);
  }

  private rule(list: ListGeometry | undefined): void {
    const { rule } = this.preset;
    const indent = list ? listTextStart(list) : 0;
    const width = this.textWidth - indent;
    const color = this.color(rule.color);
    this.blocks.push({
      rows: [
        {
          // As in the .docx: space before, a 1 pt line, the border, then space after.
          height: rule.spaceBefore + 1 + rule.width + rule.spaceAfter,
          draw: (x, y) => {
            const middle = y + rule.spaceBefore + 1 + rule.width / 2;
            return [{ kind: "stroke", x1: x, y1: middle, x2: x + width, y2: middle, width: rule.width, color }];
          },
        },
      ],
      x: this.frameLeft + indent,
      spaceBefore: 0,
      spaceAfter: 0,
    });
  }

  private table(block: Table, list: ListGeometry | undefined): void {
    const { table, fonts } = this.preset;
    const indent = list ? listTextStart(list) : 0;
    const widths = columnWidths(block, this.textWidth - indent, this.preset);
    const [padY, padX] = table.cellPadding;
    const border = { width: table.borderWidth, color: this.color(table.border) };
    const lineHeight = table.size * table.lineHeight;
    const textBase: BaseStyle = { family: fonts.body, bold: false, italic: false, size: table.size, color: this.color("text") };
    const headerBase: BaseStyle = { ...textBase, bold: table.headerBold, color: this.color(table.headerColor) };
    const headerFill = this.color(table.headerBackground);

    const cellLines = (cells: TableCell[], base: BaseStyle) =>
      widths.map((width, column) =>
        this.lines(cells[column]?.content ?? [], base, width - 2 * padX, lineHeight, block.align[column] ?? "left", this.cellPictureHeight),
      );

    const tableRow = (columns: Line[][], header: boolean): Row => {
      const contentHeight = Math.max(...columns.map((lines) => lines.reduce((sum, line) => sum + line.height, 0)));
      const height = contentHeight + 2 * padY;
      return {
        height,
        draw: (x, y) => {
          const items: PageItem[] = [];
          let left = x;
          widths.forEach((width, column) => {
            if (header) items.push({ kind: "rect", x: left, y, width, height, color: headerFill });
            let top = y + padY;
            for (const line of columns[column]!) {
              items.push({ kind: "line", x: left + padX, y: top, line });
              top += line.height;
            }
            items.push(...cellBorders(left, y, width, height, border, { top: header, left: column === 0 }));
            left += width;
          });
          return items;
        },
        // A row that continues on the next page breaks between lines in every cell.
        split: (available) => {
          const fits = columns.map((lines) => {
            let fit = 0;
            let used = 2 * padY;
            while (fit < lines.length && used + lines[fit]!.height <= available) used += lines[fit++]!.height;
            return fit;
          });
          if (fits.every((fit) => fit === 0) || fits.every((fit, column) => fit === columns[column]!.length)) return undefined;
          return [
            tableRow(columns.map((lines, column) => lines.slice(0, fits[column])), header),
            tableRow(columns.map((lines, column) => lines.slice(fits[column])), header),
          ];
        },
      };
    };

    const header = tableRow(cellLines(block.header, headerBase), true);
    const rows = block.rows.map((cells) => tableRow(cellLines(cells, textBase), false));
    this.blocks.push({ rows: [header, ...rows], x: this.frameLeft + indent, spaceBefore: 0, spaceAfter: 0, repeat: header });
    this.spacer(table.spaceAfter);
  }
}

/** Borders drawn just inside a box, so none of their width reaches past its edges. */
function boxBorders(x: number, y: number, width: number, height: number, border: { width: number; color: string }): PageItem[] {
  return cellBorders(x, y, width, height, border, { top: true, left: true });
}

/** A cell's right and bottom borders, plus its top and left ones when it starts a row or column. */
function cellBorders(
  x: number,
  y: number,
  width: number,
  height: number,
  border: { width: number; color: string },
  edges: { top: boolean; left: boolean },
): PageItem[] {
  const half = border.width / 2;
  const stroke = (x1: number, y1: number, x2: number, y2: number): PageItem => ({ kind: "stroke", x1, y1, x2, y2, ...border });
  const items = [stroke(x + width - half, y, x + width - half, y + height), stroke(x, y + height - half, x + width, y + height - half)];
  if (edges.top) items.push(stroke(x, y + half, x + width, y + half));
  if (edges.left) items.push(stroke(x + half, y, x + half, y + height));
  return items;
}

export function layoutDocument(model: DocumentModel, preset: Preset, fonts: FontSource, options: DocumentLayoutOptions): LaidOutDocument {
  return new DocumentLayout(preset, fonts, options).layout(model);
}
