// Compiles a preset into Word styles, list numbering levels and page geometry.
// Word measures paragraph spacing and indents in twips (1/20 pt) and font sizes in half-points.

import {
  AlignmentType,
  LevelFormat,
  LineRuleType,
  ShadingType,
  type ILevelsOptions,
  type IParagraphStylePropertiesOptions,
  type IRunStylePropertiesOptions,
  type ISectionPropertiesOptions,
  type IStylesOptions,
} from "docx";
import { resolveColor } from "../presets/colors";
import type { HeadingStyle, Preset } from "../presets/types";

export const STYLE_IDS = {
  inlineCode: "InlineCode",
  internalLink: "InternalLink",
  listParagraph: "ListParagraph",
} as const;

const PAGE_SIZES = {
  A4: { width: 11906, height: 16838 },
  Letter: { width: 12240, height: 15840 },
} as const;

/** Word supports nine list levels. */
const LIST_LEVELS = 9;

export const twips = (points: number): number => Math.round(points * 20);
export const halfPoints = (points: number): number => Math.round(points * 2);

/**
 * Exact line spacing equal to size × line height. CSS line-height multiplies the font size, while
 * Word's "multiple" spacing multiplies the font's own metrics, so only exact spacing matches CSS.
 */
export function exactLine(size: number, lineHeight: number): { line: number; lineRule: typeof LineRuleType.EXACT } {
  return { line: twips(size * lineHeight), lineRule: LineRuleType.EXACT };
}

function headingStyle(preset: Preset, heading: HeadingStyle) {
  const run: IRunStylePropertiesOptions = {
    font: preset.fonts[heading.font ?? "heading"],
    size: halfPoints(heading.size),
    bold: heading.bold,
    italics: heading.italic ?? false,
    color: resolveColor(preset, heading.color ?? "text"),
  };
  const paragraph: IParagraphStylePropertiesOptions = {
    spacing: {
      before: twips(heading.spaceBefore),
      after: twips(heading.spaceAfter),
      ...exactLine(heading.size, heading.lineHeight ?? preset.body.lineHeight),
    },
    keepNext: true,
  };
  return { run, paragraph };
}

export function compileStyles(preset: Preset): IStylesOptions {
  const { body, headings } = preset;
  return {
    default: {
      document: {
        run: {
          font: preset.fonts.body,
          size: halfPoints(body.size),
          color: resolveColor(preset, "text"),
        },
        paragraph: {
          spacing: {
            before: twips(body.spaceBefore),
            after: twips(body.spaceAfter),
            ...exactLine(body.size, body.lineHeight),
          },
        },
      },
      heading1: headingStyle(preset, headings.h1),
      heading2: headingStyle(preset, headings.h2),
      heading3: headingStyle(preset, headings.h3),
      heading4: headingStyle(preset, headings.h4),
      heading5: headingStyle(preset, headings.h5),
      heading6: headingStyle(preset, headings.h6),
      listParagraph: {
        paragraph: { spacing: { before: 0, after: twips(preset.lists.itemSpacing) } },
      },
      hyperlink: {
        run: {
          color: resolveColor(preset, preset.link.color),
          underline: preset.link.underline ? {} : undefined,
        },
      },
    },
    characterStyles: [
      {
        id: STYLE_IDS.inlineCode,
        name: "Inline Code",
        basedOn: "DefaultParagraphFont",
        run: {
          font: preset.fonts.mono,
          size: halfPoints(preset.inlineCode.size),
          color: resolveColor(preset, preset.inlineCode.color),
          shading: { type: ShadingType.CLEAR, color: "auto", fill: resolveColor(preset, preset.inlineCode.background) },
        },
      },
      {
        id: STYLE_IDS.internalLink,
        name: "Internal Link",
        basedOn: "DefaultParagraphFont",
        run: {
          color: resolveColor(preset, preset.link.color),
          underline: preset.link.underline ? {} : undefined,
        },
      },
    ],
  };
}

/** Left edge of list text at a nesting level, with the bullet hanging before it. */
function levelIndent(preset: Preset, level: number) {
  const { indent, hanging } = preset.lists;
  return { left: twips(indent * level + hanging), hanging: twips(hanging) };
}

export function bulletLevels(preset: Preset): ILevelsOptions[] {
  const { bullets } = preset.lists;
  return Array.from({ length: LIST_LEVELS }, (_, level) => ({
    level,
    format: LevelFormat.BULLET,
    text: bullets[level % bullets.length] ?? "•",
    alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: levelIndent(preset, level) } },
  }));
}

/** Every level is decimal, as in Obsidian's reading view; `start` applies to the outermost level. */
export function orderedLevels(preset: Preset, start: number): ILevelsOptions[] {
  return Array.from({ length: LIST_LEVELS }, (_, level) => ({
    level,
    format: LevelFormat.DECIMAL,
    text: `%${level + 1}.`,
    start: level === 0 ? start : 1,
    alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: levelIndent(preset, level) } },
  }));
}

/** Indent for a later paragraph inside a list item, aligned with the item's text. */
export function listContinuationIndent(preset: Preset, level: number): { left: number } {
  return { left: levelIndent(preset, level).left };
}

export function compilePage(preset: Preset): ISectionPropertiesOptions {
  const [top, right, bottom, left] = preset.page.margins;
  return {
    page: {
      size: PAGE_SIZES[preset.page.size],
      margin: { top: twips(top), right: twips(right), bottom: twips(bottom), left: twips(left) },
    },
  };
}

/** Width available to text, in points, which the preview column also uses. */
export function textWidthPoints(preset: Preset): number {
  const [, right, , left] = preset.page.margins;
  return PAGE_SIZES[preset.page.size].width / 20 - left - right;
}
