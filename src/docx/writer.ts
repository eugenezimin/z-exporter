// Writes the intermediate model as a .docx using the styles and numbering compiled from a preset.

import {
  AlignmentType,
  Document,
  ExternalHyperlink,
  HeadingLevel as DocxHeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  WidthType,
  type INumberingOptions,
  type ParagraphChild,
} from "docx";
import {
  atLeastLine,
  border,
  cellMargins,
  compilePage,
  compileStyles,
  listGeometry,
  listLevels,
  listMarkers,
  listTextStart,
  ruleParagraph,
  spacerParagraph,
  STYLE_IDS,
  textWidthPoints,
  twips,
  type ListGeometry,
} from "../compile/word";
import { estimateTextWidth, type MeasureText } from "../compile/measure";
import type {
  Block,
  CellAlignment,
  CodeBlock,
  DocumentModel,
  HeadingLevel,
  Image,
  Inline,
  List,
  Table as ModelTable,
  TableCell as ModelTableCell,
  TextRun as ModelTextRun,
} from "../model/types";
import { resolveColor } from "../presets/colors";
import type { Preset } from "../presets/types";

const HEADINGS: Record<HeadingLevel, (typeof DocxHeadingLevel)[keyof typeof DocxHeadingLevel]> = {
  1: DocxHeadingLevel.HEADING_1,
  2: DocxHeadingLevel.HEADING_2,
  3: DocxHeadingLevel.HEADING_3,
  4: DocxHeadingLevel.HEADING_4,
  5: DocxHeadingLevel.HEADING_5,
  6: DocxHeadingLevel.HEADING_6,
};

const ALIGNMENT: Record<CellAlignment, (typeof AlignmentType)[keyof typeof AlignmentType]> = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
};

/** docx sizes pictures in pixels at 96 per inch. */
const PT_TO_PX = 96 / 72;

type NumberingConfig = INumberingOptions["config"][number];
type BodyChild = Paragraph | Table;

/** Where a list paragraph sits: which numbering it uses and where its marker and text go. */
interface ListContext {
  reference: string;
  geometry: ListGeometry;
}

/** "full" stretches pictures that stand alone across the text width; "original" keeps their rendered size. */
export type ImageSizing = "full" | "original";

export interface WriteOptions {
  /** Measures text in a given font; defaults to a font-independent estimate. */
  measureText?: MeasureText;
  /** How to size pictures whose size the note didn't set; defaults to "full". */
  imageSizing?: ImageSizing;
}

/** Inline content is laid out in a box this wide, in points, with this text size and line height. */
interface InlineBox {
  width: number;
  size: number;
  lineHeight: number;
}

class Writer {
  private readonly numbering: NumberingConfig[] = [];
  private readonly textWidth: number;
  private readonly measureText: MeasureText;
  private readonly imageSizing: ImageSizing;

  constructor(
    private readonly preset: Preset,
    options: WriteOptions,
  ) {
    this.textWidth = textWidthPoints(preset);
    this.measureText = options.measureText ?? estimateTextWidth;
    this.imageSizing = options.imageSizing ?? "full";
  }

  document(model: DocumentModel): Document {
    const children = model.blocks.flatMap((block) => this.block(block, undefined));
    return new Document({
      title: model.title,
      styles: compileStyles(this.preset),
      numbering: { config: this.numbering },
      sections: [{ properties: compilePage(this.preset), children }],
    });
  }

  private block(block: Block, list: ListContext | undefined): BodyChild[] {
    switch (block.kind) {
      case "heading":
        return [new Paragraph({ heading: HEADINGS[block.level], children: this.inlines(block.content, this.bodyBox()) })];
      case "paragraph":
        return [this.paragraph(block.content, list)];
      case "list":
        return this.list(block, list);
      case "code":
        return this.code(block, list);
      case "rule":
        return [new Paragraph(ruleParagraph(this.preset))];
      case "table":
        return this.table(block, list);
    }
  }

  private bodyBox(indent = 0): InlineBox {
    return { width: this.textWidth - indent, size: this.preset.body.size, lineHeight: this.preset.body.lineHeight };
  }

  private paragraph(content: Inline[], list: ListContext | undefined): Paragraph {
    const indent = list ? { left: twips(listTextStart(list.geometry)) } : undefined;
    const box = this.bodyBox(list ? listTextStart(list.geometry) : 0);
    return new Paragraph({
      children: this.inlines(content, box),
      ...(list ? { style: STYLE_IDS.listParagraph, indent } : {}),
      ...this.pictureLayout(content, box),
    });
  }

  /** Paragraphs holding pictures need room to grow, and a lone picture follows the preset alignment. */
  private pictureLayout(content: Inline[], box: InlineBox) {
    if (!content.some((inline) => inline.kind === "image")) return {};
    const onlyPictures = content.every((inline) => inline.kind === "image" || inline.kind === "break");
    return {
      spacing: atLeastLine(box.size, box.lineHeight),
      ...(onlyPictures && this.preset.image.align === "center" ? { alignment: AlignmentType.CENTER } : {}),
    };
  }

  private list(list: List, parent: ListContext | undefined): BodyChild[] {
    // Every list gets its own numbering so that ordered lists restart and keep their start number.
    const reference = `list-${this.numbering.length + 1}`;
    const depth = parent ? parent.geometry.depth + 1 : 0;
    const { body, fonts } = this.preset;
    const widest = Math.max(
      ...listMarkers(this.preset, list.ordered, list.start, list.items.length, depth).map((marker) =>
        this.measureText(marker, fonts.body, body.size),
      ),
    );
    const geometry = listGeometry(this.preset, widest, parent?.geometry);
    this.numbering.push({ reference, levels: listLevels(this.preset, list.ordered, list.start, geometry) });
    const context: ListContext = { reference, geometry };
    const box = this.bodyBox(listTextStart(geometry));

    return list.items.flatMap((item) => {
      const [first, ...rest] = item.blocks;
      const marker = first?.kind === "paragraph" ? first.content : [];
      const head = new Paragraph({
        style: STYLE_IDS.listParagraph,
        numbering: { reference, level: geometry.depth },
        children: this.inlines(marker, box),
        ...this.pictureLayout(marker, box),
      });
      const remaining = first?.kind === "paragraph" ? rest : item.blocks;
      return [head, ...remaining.flatMap((block) => this.block(block, context))];
    });
  }

  /** Left offset and available width for a block-level box, which moves right inside list items. */
  private blockFrame(list: ListContext | undefined): { indent: number; width: number } {
    const indent = list ? listTextStart(list.geometry) : 0;
    return { indent, width: this.textWidth - indent };
  }

  private code(block: CodeBlock, list: ListContext | undefined): BodyChild[] {
    const { codeBlock } = this.preset;
    const frame = this.blockFrame(list);
    const line = border(this.preset, codeBlock.border, codeBlock.borderWidth);
    const table = new Table({
      width: { size: twips(frame.width), type: WidthType.DXA },
      columnWidths: [twips(frame.width)],
      layout: TableLayoutType.FIXED,
      indent: { size: twips(frame.indent), type: WidthType.DXA },
      borders: { top: line, bottom: line, left: line, right: line },
      rows: [
        new TableRow({
          cantSplit: false,
          children: [
            new TableCell({
              width: { size: twips(frame.width), type: WidthType.DXA },
              margins: cellMargins(codeBlock.padding),
              shading: { type: ShadingType.CLEAR, color: "auto", fill: resolveColor(this.preset, codeBlock.background) },
              children: block.lines.map(
                (text) => new Paragraph({ style: STYLE_IDS.codeBlock, children: [new TextRun({ text })] }),
              ),
            }),
          ],
        }),
      ],
    });
    return [table, new Paragraph(spacerParagraph(codeBlock.spaceAfter))];
  }

  private table(block: ModelTable, list: ListContext | undefined): BodyChild[] {
    const { table } = this.preset;
    const frame = this.blockFrame(list);
    const widths = this.columnWidths(block, frame.width);
    const line = border(this.preset, table.border, table.borderWidth);
    const headerFill = resolveColor(this.preset, table.headerBackground);

    const row = (cells: ModelTableCell[], header: boolean) =>
      new TableRow({
        tableHeader: header,
        children: widths.map((width, column) =>
          this.tableCell(cells[column], width, block.align[column], header ? headerFill : undefined),
        ),
      });

    const result = new Table({
      width: { size: twips(widths.reduce((sum, width) => sum + width, 0)), type: WidthType.DXA },
      columnWidths: widths.map(twips),
      layout: TableLayoutType.FIXED,
      indent: { size: twips(frame.indent), type: WidthType.DXA },
      margins: cellMargins(table.cellPadding),
      borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
      rows: [row(block.header, true), ...block.rows.map((cells) => row(cells, false))],
    });
    return [result, new Paragraph(spacerParagraph(table.spaceAfter))];
  }

  /**
   * Keeps the proportions of the rendered columns, or makes them equal when the layout gave none.
   * Full-width tables stretch to the available width; others only shrink when they're too wide.
   */
  private columnWidths(block: ModelTable, available: number): number[] {
    const count = Math.max(block.header.length, ...block.rows.map((cells) => cells.length), 1);
    const measured = block.columnWidths.length === count ? block.columnWidths : [];
    if (measured.length === 0) return Array.from({ length: count }, () => available / count);
    const total = measured.reduce((sum, width) => sum + width, 0);
    const stretch = this.preset.table.width === "full" || total > available;
    return stretch ? measured.map((width) => (width * available) / total) : measured;
  }

  private tableCell(
    cell: ModelTableCell | undefined,
    width: number,
    align: CellAlignment | undefined,
    headerFill: string | undefined,
  ): TableCell {
    const { table } = this.preset;
    const content = cell?.content ?? [];
    const box: InlineBox = { width: width - 2 * table.cellPadding[1], size: table.size, lineHeight: table.lineHeight };
    const emphasized = headerFill !== undefined && table.headerBold;
    return new TableCell({
      width: { size: twips(width), type: WidthType.DXA },
      ...(headerFill ? { shading: { type: ShadingType.CLEAR, color: "auto", fill: headerFill } } : {}),
      children: [
        new Paragraph({
          style: STYLE_IDS.tableText,
          ...(align ? { alignment: ALIGNMENT[align] } : {}),
          children: this.inlines(
            emphasized ? content.map((inline) => (inline.kind === "text" ? { ...inline, marks: { ...inline.marks, bold: true } } : inline)) : content,
            box,
          ),
          ...this.pictureLayout(content, box),
        }),
      ],
    });
  }

  private inlines(inlines: Inline[], box: InlineBox): ParagraphChild[] {
    const children: ParagraphChild[] = [];
    const alone = inlines.every((inline) => inline.kind === "image" || inline.kind === "break");
    let index = 0;
    while (index < inlines.length) {
      const inline = inlines[index]!;
      const href = inline.kind === "text" ? inline.marks.href : undefined;
      if (href === undefined) {
        const child = this.run(inline, box, alone);
        if (child) children.push(child);
        index += 1;
        continue;
      }
      // Consecutive runs pointing at the same target share one hyperlink.
      const runs: TextRun[] = [];
      while (index < inlines.length) {
        const next = inlines[index]!;
        if (next.kind !== "text" || next.marks.href !== href) break;
        runs.push(new TextRun({ text: next.text, ...this.runFormatting(next) }));
        index += 1;
      }
      children.push(new ExternalHyperlink({ link: href, children: runs }));
    }
    return children;
  }

  private run(inline: Inline, box: InlineBox, alone: boolean): ParagraphChild | undefined {
    switch (inline.kind) {
      case "break":
        return new TextRun({ break: 1 });
      case "image":
        return this.picture(inline, box, alone);
      case "text":
        return new TextRun({ text: inline.text, ...this.runFormatting(inline) });
    }
  }

  /**
   * A size set in the note wins, then a picture alone in its paragraph fills the box when sizing
   * is "full"; anything else keeps its rendered size. Nothing grows wider than its box.
   */
  private picture(image: Image, box: InlineBox, alone: boolean): ImageRun | undefined {
    if (!image.data || image.width <= 0 || image.height <= 0) return undefined;
    const fill = alone && !image.sized && this.imageSizing === "full";
    const scale = fill ? box.width / image.width : Math.min(1, box.width / image.width);
    return new ImageRun({
      type: image.data.type,
      data: image.data.bytes,
      transformation: {
        width: Math.round(image.width * scale * PT_TO_PX),
        height: Math.round(image.height * scale * PT_TO_PX),
      },
      altText: { name: image.alt || "Image", description: image.alt, title: image.alt },
    });
  }

  private runFormatting({ marks }: ModelTextRun) {
    const style = marks.code
      ? STYLE_IDS.inlineCode
      : marks.href
        ? "Hyperlink"
        : marks.internalLink
          ? STYLE_IDS.internalLink
          : undefined;
    return {
      style,
      bold: marks.bold,
      italics: marks.italic,
      strike: marks.strike,
      shading: marks.highlight
        ? { type: ShadingType.CLEAR, color: "auto", fill: resolveColor(this.preset, this.preset.highlight.background) }
        : undefined,
    };
  }
}

export function buildDocument(model: DocumentModel, preset: Preset, options: WriteOptions = {}): Document {
  return new Writer(preset, options).document(model);
}

export async function writeDocx(model: DocumentModel, preset: Preset, options: WriteOptions = {}): Promise<ArrayBuffer> {
  return Packer.toArrayBuffer(buildDocument(model, preset, options));
}
