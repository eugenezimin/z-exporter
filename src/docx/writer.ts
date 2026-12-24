// Writes the intermediate model as a .docx using the styles and numbering compiled from a preset.

import {
  AlignmentType,
  Bookmark,
  Document,
  ExternalHyperlink,
  Footer,
  Header,
  HeadingLevel as DocxHeadingLevel,
  ImageRun,
  InternalHyperlink,
  Packer,
  PageNumber,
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
  exactLine,
  halfPoints,
  listLevels,
  ruleParagraph,
  spacerParagraph,
  STYLE_IDS,
  syntaxStyleId,
  textWidthPoints,
  twips,
} from "../compile/word";
import { listGeometry, listMarkers, listTextStart, type ListGeometry } from "../layout/lists";
import { pictureHeightLimit, pictureSize, picturesOnly, type ImageSizing } from "../layout/pictures";
import { PAGE_NUMBER_LINE_HEIGHT, pageNumberParts, pageNumberPlace } from "../layout/page-numbers";
import { columnWidths } from "../layout/tables";
import { estimateTextWidth, type MeasureText } from "../compile/measure";
import { findHeading, headingText } from "../model/headings";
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
  /** The tallest a picture may be and still fit on a page. */
  pictureHeight: number;
}

class Writer {
  private readonly numbering: NumberingConfig[] = [];
  private readonly textWidth: number;
  private readonly pictureHeight: number;
  private readonly cellPictureHeight: number;
  private readonly measureText: MeasureText;
  private readonly imageSizing: ImageSizing;
  private readonly headings: { level: number; title: string; id: string }[] = [];
  private readonly headingIds = new Map<Block, string>();

  constructor(
    private readonly preset: Preset,
    options: WriteOptions,
  ) {
    this.textWidth = textWidthPoints(preset);
    this.pictureHeight = pictureHeightLimit(preset);
    this.cellPictureHeight = pictureHeightLimit(preset, true);
    this.measureText = options.measureText ?? estimateTextWidth;
    this.imageSizing = options.imageSizing ?? "full";
  }

  document(model: DocumentModel): Document {
    this.headings.length = 0;
    this.headingIds.clear();
    this.collectHeadings(model.blocks);
    const children = model.blocks.flatMap((block) => this.block(block, undefined));
    return new Document({
      title: model.title,
      styles: compileStyles(this.preset),
      // Without this, Word stretches a justified line that ends in a manual line break across the page.
      compatibility: { doNotExpandShiftReturn: true },
      numbering: { config: this.numbering },
      sections: [{ properties: compilePage(this.preset), ...this.pageNumbers(), children }],
    });
  }

  /** A header or footer with the page number as live Word fields, so it stays right after editing. */
  private pageNumbers(): { headers?: { default: Header }; footers?: { default: Footer } } {
    const { pageNumbers, fonts } = this.preset;
    const place = pageNumberPlace(pageNumbers.position);
    if (!place) return {};
    const run = { font: fonts.body, size: halfPoints(pageNumbers.size), color: resolveColor(this.preset, pageNumbers.color) };
    const paragraph = new Paragraph({
      alignment: ALIGNMENT[place.align],
      spacing: { before: 0, after: 0, ...exactLine(pageNumbers.size, PAGE_NUMBER_LINE_HEIGHT) },
      children: pageNumberParts(pageNumbers.format).map((part) =>
        part.kind === "text"
          ? new TextRun({ ...run, text: part.text })
          : new TextRun({ ...run, children: [part.kind === "page" ? PageNumber.CURRENT : PageNumber.TOTAL_PAGES] }),
      ),
    });
    return place.edge === "top"
      ? { headers: { default: new Header({ children: [paragraph] }) } }
      : { footers: { default: new Footer({ children: [paragraph] }) } };
  }

  /** Marks every heading with a Word bookmark before links are written, since a link may come first. */
  private collectHeadings(blocks: readonly Block[]): void {
    for (const block of blocks) {
      if (block.kind === "heading") {
        // Word bookmark names take letters, digits and underscores, and start with a letter.
        const id = `heading_${this.headings.length + 1}`;
        this.headings.push({ level: block.level, title: headingText(block.content), id });
        this.headingIds.set(block, id);
      } else if (block.kind === "list") {
        for (const item of block.items) this.collectHeadings(item.blocks);
      }
    }
  }

  private block(block: Block, list: ListContext | undefined): BodyChild[] {
    switch (block.kind) {
      case "heading": {
        const content = this.inlines(block.content, this.bodyBox());
        const id = this.headingIds.get(block);
        const children = id ? [new Bookmark({ id, children: content })] : content;
        return [new Paragraph({ heading: HEADINGS[block.level], children })];
      }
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
    const { body } = this.preset;
    return { width: this.textWidth - indent, size: body.size, lineHeight: body.lineHeight, pictureHeight: this.pictureHeight };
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
    const onlyPictures = picturesOnly(content);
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
                (spans) =>
                  new Paragraph({
                    style: STYLE_IDS.codeBlock,
                    children: spans.map(({ text, token }) => new TextRun(token ? { text, style: syntaxStyleId(token) } : { text })),
                  }),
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
    const widths = columnWidths(block, frame.width, this.preset);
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

  private tableCell(
    cell: ModelTableCell | undefined,
    width: number,
    align: CellAlignment | undefined,
    headerFill: string | undefined,
  ): TableCell {
    const { table } = this.preset;
    const content = cell?.content ?? [];
    const box: InlineBox = {
      width: width - 2 * table.cellPadding[1],
      size: table.size,
      lineHeight: table.lineHeight,
      pictureHeight: this.cellPictureHeight,
    };
    return new TableCell({
      width: { size: twips(width), type: WidthType.DXA },
      ...(headerFill ? { shading: { type: ShadingType.CLEAR, color: "auto", fill: headerFill } } : {}),
      children: [
        new Paragraph({
          style: headerFill ? STYLE_IDS.tableHeader : STYLE_IDS.tableText,
          ...(align ? { alignment: ALIGNMENT[align] } : {}),
          children: this.inlines(content, box),
          ...this.pictureLayout(content, box),
        }),
      ],
    });
  }

  private inlines(inlines: Inline[], box: InlineBox): ParagraphChild[] {
    const children: ParagraphChild[] = [];
    const alone = picturesOnly(inlines);
    let index = 0;
    while (index < inlines.length) {
      const inline = inlines[index]!;
      if (inline.kind !== "text") {
        const child = this.run(inline, box, alone);
        if (child) children.push(child);
        index += 1;
        continue;
      }
      const marks = inline.marks;
      const href = marks.href;
      if (href === undefined) {
        const child = this.run(inline, box, alone);
        if (child) children.push(child);
        index += 1;
        continue;
      }
      const internalLink = Boolean(marks.internalLink);
      const internal = internalLink || href.startsWith("#");
      // Consecutive runs pointing at the same target share one hyperlink.
      const runs: TextRun[] = [];
      while (index < inlines.length) {
        const next = inlines[index]!;
        if (next.kind !== "text" || next.marks.href !== href || Boolean(next.marks.internalLink) !== internalLink) break;
        runs.push(new TextRun({ text: next.text, ...this.runFormatting(next) }));
        index += 1;
      }
      if (!internal) {
        children.push(new ExternalHyperlink({ link: href, children: runs }));
      } else if (href.startsWith("#")) {
        const heading = findHeading(this.headings, href.slice(1));
        if (heading) children.push(new InternalHyperlink({ anchor: heading.id, children: runs }));
        else children.push(...runs);
      } else {
        // Links to other notes can't resolve inside the exported file.
        children.push(...runs);
      }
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

  private picture(image: Image, box: InlineBox, alone: boolean): ImageRun | undefined {
    const size = pictureSize(image, { width: box.width, height: box.pictureHeight }, alone, this.imageSizing);
    // The export converts SVG to PNG for Word (see keptFormats), since Word drops draw.io's labels.
    if (!size || !image.data || image.data.type === "svg") return undefined;
    return new ImageRun({
      type: image.data.type,
      data: image.data.bytes,
      transformation: { width: Math.round(size.width * PT_TO_PX), height: Math.round(size.height * PT_TO_PX) },
      altText: { name: image.alt || "Image", description: image.alt, title: image.alt },
    });
  }

  private runFormatting({ marks }: ModelTextRun) {
    const style = marks.code
      ? STYLE_IDS.inlineCode
      : marks.internalLink || marks.href?.startsWith("#")
        ? STYLE_IDS.internalLink
        : marks.href
          ? "Hyperlink"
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

export async function writeDocx(model: DocumentModel, preset: Preset, options: WriteOptions = {}): Promise<ArrayBuffer> {
  return Packer.toArrayBuffer(new Writer(preset, options).document(model));
}
