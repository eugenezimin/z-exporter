// Page numbers as every format draws them: the text a format such as "Page {page} of {total}"
// stands for, and the place on the page where it goes. Each number sits in the top or bottom
// margin, its line centered halfway between the paper's edge and the text, and lines up with the
// left edge, the middle or the right edge of the text column, as Word's header tabs do.

import type { PageNumberPosition, Preset } from "../presets/types";

/** A piece of a page number format: literal text, the page's own number, or the number of pages. */
export type PageNumberPart = { kind: "text"; text: string } | { kind: "page" } | { kind: "total" };

export interface PageNumberPlace {
  edge: "top" | "bottom";
  align: "left" | "center" | "right";
}

/** A page number's line is this many times its font size, in Word as in both PDF engines. */
export const PAGE_NUMBER_LINE_HEIGHT = 1.2;

const TOKEN = /\{(page|total)\}/gi;

/** Splits a format into text and numbers. Braces around anything but page or total stay as text. */
export function pageNumberParts(format: string): PageNumberPart[] {
  const parts: PageNumberPart[] = [];
  let at = 0;
  for (const match of format.matchAll(TOKEN)) {
    if (match.index > at) parts.push({ kind: "text", text: format.slice(at, match.index) });
    parts.push({ kind: match[1]!.toLowerCase() === "page" ? "page" : "total" });
    at = match.index + match[0].length;
  }
  if (at < format.length) parts.push({ kind: "text", text: format.slice(at) });
  return parts;
}

/** The text of one page's number. */
export function pageNumberText(format: string, page: number, total: number): string {
  return pageNumberParts(format)
    .map((part) => (part.kind === "text" ? part.text : String(part.kind === "page" ? page : total)))
    .join("");
}

/** Where numbers in this position go, or undefined when pages aren't numbered. */
export function pageNumberPlace(position: PageNumberPosition): PageNumberPlace | undefined {
  if (position === "none") return undefined;
  const [edge, align] = position.split("-") as [PageNumberPlace["edge"], PageNumberPlace["align"]];
  return { edge, align };
}

/** The height of a page number's line, in points. */
export function pageNumberLineHeight(preset: Preset): number {
  return preset.pageNumbers.size * PAGE_NUMBER_LINE_HEIGHT;
}

/**
 * How far a page number's line stands from the paper's edge it is near, in points: from the top
 * edge to the top of the line, or from the bottom edge to the bottom of the line.
 */
export function pageNumberDistance(preset: Preset, edge: PageNumberPlace["edge"]): number {
  const margin = edge === "top" ? preset.page.margins[0] : preset.page.margins[2];
  return Math.max(0, (margin - pageNumberLineHeight(preset)) / 2);
}
