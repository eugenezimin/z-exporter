// Compiles a preset into CSS that lays a document out the way Word lays out the .docx compiled
// from the same preset. Every rule here mirrors one in compile/word.ts.

import { pageNumberLineHeight, pageNumberParts, pageNumberPlace } from "../layout/page-numbers";
import type { SyntaxToken } from "../model/types";
import { resolveColor } from "../presets/colors";
import type { FontRole, HeadingStyle, Preset } from "../presets/types";
import { pageSizePoints, textWidthPoints } from "./word";

/** One CSS pixel in points. */
const PX = 0.75;
/** Room beside the text column for borders that Chromium paints on whole pixels. */
const SIDE_SLACK = 2;

export interface CssOptions {
  /**
   * Lays the document out on the preset's page, as Word does, which is what printing to PDF
   * needs. Without it the text fills whatever width it is given, and nothing refers to paper,
   * margins or page breaks.
   */
  paged?: boolean;
  /**
   * Prints the preset's page numbers in the page margins (the default). Chromium's PDF printing
   * draws them itself, so it turns this off to keep every number from appearing twice.
   */
  pageNumbers?: boolean;
}

/** Room around a document that isn't laid out on a page. */
const UNPAGED_PADDING = "24px";

export interface PrintPage {
  width: number;
  height: number;
  /** Top, right, bottom, left margins of the printed page, in points. */
  margins: [number, number, number, number];
}

/**
 * Page geometry for printing. Chromium clips each page to its printable area but paints borders
 * on whole pixels, so a border lying on a fractional edge loses part of its width. The printable
 * area is therefore a little wider than the text column on both sides, and its top and bottom
 * edges sit on whole pixels; the text column itself keeps the preset's position and width.
 */
export function printPage(preset: Preset): PrintPage {
  const { width, height } = pageSizePoints(preset);
  const [top, right, bottom, left] = preset.page.margins;
  const snappedTop = Math.round(top / PX) * PX;
  const bottomEdge = Math.floor((height - bottom) / PX - 0.25) * PX;
  return { width, height, margins: [snappedTop, right - SIDE_SLACK, height - bottomEdge, left - SIDE_SLACK] };
}

const GENERIC_FAMILY: Record<FontRole, string> = { body: "sans-serif", heading: "sans-serif", mono: "monospace" };

/** Points with at most three decimals, which is finer than Word's twips. */
export const pt = (points: number): string => `${Number(points.toFixed(3))}pt`;

/** The class of a span holding one kind of syntax token in a code line. */
export const syntaxClass = (token: SyntaxToken): string => `wx-syntax-${token}`;

function color(preset: Preset, ref: string): string {
  return `#${resolveColor(preset, ref).toLowerCase()}`;
}

function family(preset: Preset, role: FontRole): string {
  return `"${preset.fonts[role].replace(/"/g, '\\"')}", ${GENERIC_FAMILY[role]}`;
}

function rule(selector: string, declarations: Record<string, string | number | undefined>): string {
  const body = Object.entries(declarations)
    .filter(([, value]) => value !== undefined)
    .map(([property, value]) => `  ${property}: ${value};`)
    .join("\n");
  return `${selector} {\n${body}\n}`;
}

function heading(preset: Preset, level: number, style: HeadingStyle, paged: boolean): string {
  return rule(`.wx-doc h${level}`, {
    margin: 0,
    padding: `${pt(style.spaceBefore)} 0 ${pt(style.spaceAfter)}`,
    "font-family": family(preset, style.font ?? "heading"),
    "font-size": pt(style.size),
    "font-weight": style.bold ? 700 : 400,
    "font-style": style.italic ? "italic" : "normal",
    color: color(preset, style.color ?? "text"),
    "line-height": pt(style.size * (style.lineHeight ?? preset.body.lineHeight)),
    "text-align": "left",
    "break-after": paged ? "avoid" : undefined,
  });
}

/**
 * Styles for a page opened in a browser rather than printed: the text column sits on a sheet as
 * wide as the paper, with the preset's margins around it, centered on a grey background. They
 * apply to the screen only, so printing the page from a browser still follows the print rules.
 */
export function compileScreenCss(preset: Preset): string {
  const { width, height } = pageSizePoints(preset);
  const [top, right, bottom, left] = preset.page.margins;
  const rules = [
    rule("html", { background: "#e5e5e5" }),
    rule("body", { background: "transparent", padding: "24px 0" }),
    rule(".wx-doc", {
      margin: "0 auto",
      width: pt(width),
      "min-height": pt(height),
      padding: `${pt(top)} ${pt(right)} ${pt(bottom)} ${pt(left)}`,
      background: "#ffffff",
      "box-shadow": "0 1px 4px rgba(0, 0, 0, 0.25)",
    }),
  ];
  return `@media screen {\n${rules.join("\n\n")}\n}`;
}

/** A CSS string, with the characters that could end it or its style element escaped. */
function cssString(text: string): string {
  return `"${text.replace(/[\\"<\n]/g, (char) => `\\${char.charCodeAt(0).toString(16).toUpperCase()} `)}"`;
}

/**
 * The page margin box that prints the page numbers, as Chromium-based browsers print it. Its row
 * of boxes spans the printable area, which reaches a little past the text column on both sides,
 * so a number at the left or right edge is padded back in line with the text.
 */
function pageNumberBox(preset: Preset): string | undefined {
  const { pageNumbers } = preset;
  const place = pageNumberPlace(pageNumbers.position);
  if (!place) return undefined;
  const content = pageNumberParts(pageNumbers.format)
    .map((part) => (part.kind === "text" ? cssString(part.text) : part.kind === "page" ? "counter(page)" : "counter(pages)"))
    .join(" ");
  const declarations = {
    content,
    "font-family": family(preset, "body"),
    "font-size": pt(pageNumbers.size),
    "line-height": pt(pageNumberLineHeight(preset)),
    color: color(preset, pageNumbers.color),
    "text-align": place.align,
    "vertical-align": "middle",
    "padding-left": place.align === "left" ? pt(SIDE_SLACK) : undefined,
    "padding-right": place.align === "right" ? pt(SIDE_SLACK) : undefined,
  };
  const body = Object.entries(declarations)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => `    ${name}: ${value};`)
    .join("\n");
  return `  @${place.edge}-${place.align} {\n${body}\n  }`;
}

export function compileCss(preset: Preset, options: CssOptions = {}): string {
  const { body, lists, inlineCode, link, codeBlock, table } = preset;
  const paged = options.paged ?? true;
  const page = printPage(preset);
  const [top, right, bottom, left] = page.margins;
  const linkDecoration = link.underline ? "underline" : "none";
  const tableBorder = `${pt(table.borderWidth)} solid ${color(preset, table.border)}`;
  // A box that continues on the next page is closed at the break, as Word closes table cells.
  const closeAtBreaks = paged
    ? { "box-decoration-break": "clone", "-webkit-box-decoration-break": "clone" }
    : {};
  const numbers = paged && (options.pageNumbers ?? true) ? pageNumberBox(preset) : undefined;

  return [
    ...(paged
      ? [`@page {\n  size: ${pt(page.width)} ${pt(page.height)};\n  margin: ${pt(top)} ${pt(right)} ${pt(bottom)} ${pt(left)};${numbers ? `\n${numbers}` : ""}\n}`]
      : []),
    rule("*", { "box-sizing": "border-box" }),
    rule("html, body", { margin: 0, padding: 0, background: "#ffffff" }),
    // Word applies neither kerning nor ligatures unless asked, so the browser mustn't either.
    rule(".wx-doc", {
      "margin-left": paged ? pt(SIDE_SLACK) : undefined,
      width: paged ? pt(textWidthPoints(preset)) : undefined,
      padding: paged ? undefined : UNPAGED_PADDING,
      "font-family": family(preset, "body"),
      "font-size": pt(body.size),
      color: color(preset, "text"),
      "font-kerning": "none",
      "font-variant-ligatures": "none",
      "-webkit-print-color-adjust": "exact",
      "print-color-adjust": "exact",
      orphans: paged ? 2 : undefined,
      widows: paged ? 2 : undefined,
      // Word breaks a word that is wider than its line; the browser would let it overflow and then
      // shrink the whole printout to fit.
      "overflow-wrap": "anywhere",
    }),
    // Padding instead of margins: Word adds the space after one paragraph to the space before the
    // next, while CSS margins would collapse into the larger of the two.
    rule(".wx-doc p", {
      margin: 0,
      padding: `${pt(body.spaceBefore)} 0 ${pt(body.spaceAfter)}`,
      "line-height": pt(body.size * body.lineHeight),
      "text-align": body.align === "justify" ? "justify" : "left",
    }),
    rule(".wx-doc p.wx-li", { position: "relative", "padding-top": 0, "padding-bottom": pt(lists.itemSpacing) }),
    rule(".wx-doc .wx-marker", { position: "absolute", top: 0, "text-align": "left", "white-space": "nowrap" }),
    rule(".wx-doc p.wx-center", { "text-align": "center" }),
    // Without a page to size them against, pictures shrink with the window instead.
    rule(".wx-doc img", { "vertical-align": "baseline", "max-width": paged ? undefined : "100%", height: paged ? undefined : "auto" }),
    ...Object.entries(preset.headings).map(([key, style]) => heading(preset, Number(key.slice(1)), style, paged)),
    rule(".wx-doc strong", { "font-weight": 700 }),
    rule(".wx-doc em", { "font-style": "italic" }),
    rule(".wx-doc s", { "text-decoration": "line-through" }),
    rule(".wx-doc mark", { background: color(preset, preset.highlight.background), color: "inherit" }),
    rule(".wx-doc code.wx-code", {
      "font-family": family(preset, "mono"),
      "font-size": pt(inlineCode.size),
      color: color(preset, inlineCode.color),
      background: color(preset, inlineCode.background),
      "white-space": "pre-wrap",
    }),
    rule(".wx-doc a.wx-link, .wx-doc .wx-internal", {
      color: color(preset, link.color),
      "text-decoration": linkDecoration,
    }),
    rule(".wx-doc .wx-codeblock", {
      border: `${pt(codeBlock.borderWidth)} solid ${color(preset, codeBlock.border)}`,
      ...closeAtBreaks,
      background: color(preset, codeBlock.background),
      padding: `${pt(codeBlock.padding[0])} ${pt(codeBlock.padding[1])}`,
    }),
    rule(".wx-doc .wx-codeline", {
      "font-family": family(preset, "mono"),
      "font-size": pt(codeBlock.size),
      color: color(preset, codeBlock.color),
      "line-height": pt(codeBlock.size * codeBlock.lineHeight),
      // Word wraps long code lines inside the box and breaks words that don't fit.
      "white-space": "pre-wrap",
      "overflow-wrap": "anywhere",
      "text-align": "left",
    }),
    ...(Object.entries(codeBlock.syntax) as [SyntaxToken, string][]).map(([token, ref]) =>
      rule(`.wx-doc .wx-codeline .${syntaxClass(token)}`, { color: color(preset, ref) }),
    ),
    rule(".wx-doc .wx-rule > div", {
      "box-sizing": "content-box",
      height: pt(1),
      "border-bottom": `${pt(preset.rule.width)} solid ${color(preset, preset.rule.color)}`,
    }),
    rule(".wx-doc .wx-rule", { padding: `${pt(preset.rule.spaceBefore)} 0 ${pt(preset.rule.spaceAfter)}` }),
    // Collapsed borders straddle the table's edge, so on a full-width table the outer half of the
    // right border falls outside the printable area and gets clipped. Separate borders drawn on
    // the inner sides of each cell keep every line inside the table.
    // Off the page, a table that needn't span the text width sizes its columns to their content.
    rule(".wx-doc table.wx-table", {
      "border-collapse": "separate",
      "border-spacing": 0,
      "table-layout": paged || table.width === "full" ? "fixed" : "auto",
    }),
    rule(".wx-doc .wx-table th, .wx-doc .wx-table td", {
      border: 0,
      "border-right": tableBorder,
      "border-bottom": tableBorder,
      ...closeAtBreaks,
      padding: `${pt(table.cellPadding[0])} ${pt(table.cellPadding[1])}`,
      "font-size": pt(table.size),
      "line-height": pt(table.size * table.lineHeight),
      "font-weight": 400,
      color: color(preset, "text"),
      "text-align": "left",
      "vertical-align": "top",
    }),
    rule(".wx-doc .wx-table tr > :first-child", { "border-left": tableBorder }),
    rule(".wx-doc .wx-table thead th", { "border-top": tableBorder }),
    rule(".wx-doc .wx-table th", {
      background: color(preset, table.headerBackground),
      color: color(preset, table.headerColor),
      "font-weight": table.headerBold ? 700 : 400,
    }),
  ].join("\n\n");
}
