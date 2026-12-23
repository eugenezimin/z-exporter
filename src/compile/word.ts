// Compiles a preset into Word styles, list numbering levels and page geometry.
// Word measures paragraph spacing and indents in twips (1/20 pt) and font sizes in half-points.

import {
  AlignmentType,
  BorderStyle,
  LevelFormat,
  LineRuleType,
  PageOrientation,
  ShadingType,
  type IBorderOptions,
  type ILevelsOptions,
  type IParagraphStylePropertiesOptions,
  type IRunStylePropertiesOptions,
  type ISectionPropertiesOptions,
  type IStylesOptions,
} from "docx";
import { resolveColor } from "../presets/colors";
import { PAPER_SIZES, pageTwips } from "../presets/page";
import type { ListGeometry } from "../layout/lists";
import { pageNumberDistance, pageNumberPlace } from "../layout/page-numbers";
import type { SyntaxToken } from "../model/types";
import type { ColorRef, HeadingStyle, Preset } from "../presets/types";

export const STYLE_IDS = {
  inlineCode: "InlineCode",
  internalLink: "InternalLink",
  listParagraph: "ListParagraph",
  codeBlock: "CodeBlock",
  tableText: "TableText",
  tableHeader: "TableHeader",
} as const;

const capitalize = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** The character style that colors one kind of syntax token in code blocks, such as "CodeKeyword". */
export const syntaxStyleId = (token: SyntaxToken): string => `Code${capitalize(token)}`;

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
    alignment: AlignmentType.LEFT,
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
          alignment: body.align === "justify" ? AlignmentType.JUSTIFIED : AlignmentType.LEFT,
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
    paragraphStyles: [
      {
        id: STYLE_IDS.codeBlock,
        name: "Code Block",
        basedOn: "Normal",
        run: {
          font: preset.fonts.mono,
          size: halfPoints(preset.codeBlock.size),
          color: resolveColor(preset, preset.codeBlock.color),
        },
        paragraph: {
          alignment: AlignmentType.LEFT,
          spacing: { before: 0, after: 0, ...exactLine(preset.codeBlock.size, preset.codeBlock.lineHeight) },
        },
      },
      {
        id: STYLE_IDS.tableText,
        name: "Table Text",
        basedOn: "Normal",
        run: { size: halfPoints(preset.table.size) },
        paragraph: {
          alignment: AlignmentType.LEFT,
          spacing: { before: 0, after: 0, ...exactLine(preset.table.size, preset.table.lineHeight) },
        },
      },
      {
        id: STYLE_IDS.tableHeader,
        name: "Table Header",
        basedOn: STYLE_IDS.tableText,
        next: STYLE_IDS.tableText,
        run: { bold: preset.table.headerBold, color: resolveColor(preset, preset.table.headerColor) },
      },
    ],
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
      // Named styles rather than direct colors, so a reader can recolor all comments, say, at once.
      ...(Object.entries(preset.codeBlock.syntax) as [SyntaxToken, ColorRef][]).map(([token, color]) => ({
        id: syntaxStyleId(token),
        name: `Code ${capitalize(token)}`,
        basedOn: "DefaultParagraphFont",
        run: { color: resolveColor(preset, color) },
      })),
    ],
  };
}

/**
 * Numbering levels for one list. The list's own depth uses the computed geometry; the other
 * levels step by the preset indent from there, so Word's Tab and Shift+Tab still behave.
 */
export function listLevels(preset: Preset, ordered: boolean, start: number, geometry: ListGeometry): ILevelsOptions[] {
  const { bullets, indent } = preset.lists;
  return Array.from({ length: LIST_LEVELS }, (_, level) => {
    const markerStart = Math.max(0, geometry.markerStart + (level - geometry.depth) * indent);
    const paragraph = {
      indent: { left: twips(markerStart + geometry.markerBox), hanging: twips(geometry.markerBox) },
    };
    return ordered
      ? {
          level,
          format: LevelFormat.DECIMAL,
          text: `%${level + 1}.`,
          start: level === geometry.depth ? start : 1,
          alignment: AlignmentType.LEFT,
          style: { paragraph },
        }
      : {
          level,
          format: LevelFormat.BULLET,
          text: bullets[level % bullets.length] ?? "•",
          alignment: AlignmentType.LEFT,
          style: { paragraph },
        };
  });
}

export function compilePage(preset: Preset): ISectionPropertiesOptions {
  const [top, right, bottom, left] = preset.page.margins;
  const { width, height } = PAPER_SIZES[preset.page.size];
  const landscape = preset.page.orientation === "landscape";
  // A header or footer holding the page number stands as far from the paper's edge as both PDF engines put it.
  const place = pageNumberPlace(preset.pageNumbers.position);
  const numbers = place ? { [place.edge === "top" ? "header" : "footer"]: twips(pageNumberDistance(preset, place.edge)) } : {};
  return {
    page: {
      // Word takes the portrait size and turns it itself when the page is landscape.
      size: { width, height, orientation: landscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT },
      margin: { top: twips(top), right: twips(right), bottom: twips(bottom), left: twips(left), ...numbers },
    },
  };
}

/** The page size Word uses, turned the way the page is, in points. */
export function pageSizePoints(preset: Preset): { width: number; height: number } {
  const size = pageTwips(preset.page);
  return { width: size.width / 20, height: size.height / 20 };
}

/** Width available to text, in points, which the preview column also uses. */
export function textWidthPoints(preset: Preset): number {
  const [, right, , left] = preset.page.margins;
  return pageSizePoints(preset).width - left - right;
}

/** A single line border; Word measures border widths in eighths of a point. */
export function border(preset: Preset, color: ColorRef, width: number): IBorderOptions {
  return { style: BorderStyle.SINGLE, size: Math.max(2, Math.round(width * 8)), color: resolveColor(preset, color) };
}

/** Cell padding in twips from a [vertical, horizontal] pair in points. */
export function cellMargins([vertical, horizontal]: [number, number]) {
  return { top: twips(vertical), bottom: twips(vertical), left: twips(horizontal), right: twips(horizontal) };
}

/** Paragraph properties for a horizontal rule, drawn as the bottom border of an empty paragraph. */
export function ruleParagraph(preset: Preset) {
  const { rule } = preset;
  return {
    border: { bottom: { ...border(preset, rule.color, rule.width), space: 0 } },
    spacing: { before: twips(rule.spaceBefore), after: twips(rule.spaceAfter), line: twips(1), lineRule: LineRuleType.EXACT },
  };
}

/**
 * An empty paragraph exactly `points` tall. Word puts no space after a table, and two tables in a
 * row need a paragraph between them anyway, so this stands in for the CSS margin below a block.
 */
export function spacerParagraph(points: number) {
  return { spacing: { before: 0, after: 0, line: twips(Math.max(points, 1)), lineRule: LineRuleType.EXACT } };
}

/** Exact spacing clips pictures, so lines that hold one grow to fit instead. */
export function atLeastLine(size: number, lineHeight: number) {
  return { line: twips(size * lineHeight), lineRule: LineRuleType.AT_LEAST };
}
