// Writes the intermediate model as a .docx using the styles and numbering compiled from a preset.

import {
  Document,
  ExternalHyperlink,
  HeadingLevel as DocxHeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  TextRun,
  type INumberingOptions,
  type ParagraphChild,
} from "docx";
import { bulletLevels, compilePage, compileStyles, listContinuationIndent, orderedLevels, STYLE_IDS } from "../compile/word";
import type { Block, DocumentModel, HeadingLevel, Inline, List, TextRun as ModelTextRun } from "../model/types";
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

type NumberingConfig = INumberingOptions["config"][number];

/** Where a list paragraph sits: which numbering it uses and how deep it's nested. */
interface ListContext {
  reference: string;
  level: number;
}

class Writer {
  private readonly numbering: NumberingConfig[] = [];

  constructor(private readonly preset: Preset) {}

  document(model: DocumentModel): Document {
    const children = model.blocks.flatMap((block) => this.block(block, undefined));
    return new Document({
      title: model.title,
      styles: compileStyles(this.preset),
      numbering: { config: this.numbering },
      sections: [{ properties: compilePage(this.preset), children }],
    });
  }

  private block(block: Block, list: ListContext | undefined): Paragraph[] {
    switch (block.kind) {
      case "heading":
        return [new Paragraph({ heading: HEADINGS[block.level], children: this.inlines(block.content) })];
      case "paragraph":
        return [
          new Paragraph({
            children: this.inlines(block.content),
            ...(list ? { style: STYLE_IDS.listParagraph, indent: listContinuationIndent(this.preset, list.level) } : {}),
          }),
        ];
      case "list":
        return this.list(block, list);
      default:
        return [];
    }
  }

  private list(list: List, parent: ListContext | undefined): Paragraph[] {
    // Every list gets its own numbering so that ordered lists restart and keep their start number.
    const reference = `list-${this.numbering.length + 1}`;
    this.numbering.push({
      reference,
      levels: list.ordered ? orderedLevels(this.preset, list.start) : bulletLevels(this.preset),
    });
    const context: ListContext = { reference, level: parent ? parent.level + 1 : 0 };

    return list.items.flatMap((item) => {
      const [first, ...rest] = item.blocks;
      const marker = first?.kind === "paragraph" ? first.content : [];
      const head = new Paragraph({
        style: STYLE_IDS.listParagraph,
        numbering: { reference, level: context.level },
        children: this.inlines(marker),
      });
      const remaining = first?.kind === "paragraph" ? rest : item.blocks;
      return [head, ...remaining.flatMap((block) => this.block(block, context))];
    });
  }

  private inlines(inlines: Inline[]): ParagraphChild[] {
    const children: ParagraphChild[] = [];
    let index = 0;
    while (index < inlines.length) {
      const inline = inlines[index]!;
      const href = inline.kind === "text" ? inline.marks.href : undefined;
      if (href === undefined) {
        children.push(this.run(inline));
        index += 1;
        continue;
      }
      // Consecutive runs pointing at the same target share one hyperlink.
      const runs: TextRun[] = [];
      while (index < inlines.length) {
        const next = inlines[index]!;
        if (next.kind !== "text" || next.marks.href !== href) break;
        runs.push(this.run(next));
        index += 1;
      }
      children.push(new ExternalHyperlink({ link: href, children: runs }));
    }
    return children;
  }

  private run(inline: Inline): TextRun {
    if (inline.kind === "break") return new TextRun({ break: 1 });
    if (inline.kind === "image") return new TextRun({ text: "" });
    return new TextRun({ text: inline.text, ...this.runFormatting(inline) });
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

export function buildDocument(model: DocumentModel, preset: Preset): Document {
  return new Writer(preset).document(model);
}

export async function writeDocx(model: DocumentModel, preset: Preset): Promise<ArrayBuffer> {
  return Packer.toArrayBuffer(buildDocument(model, preset));
}
