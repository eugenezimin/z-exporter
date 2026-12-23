// Paper sizes and page orientation. Sizes are in twips (1/20 pt), portrait, rounded as Word rounds them,
// so the Word file asks for exactly the paper Word offers and both PDF engines lay out the same page.

import type { Orientation, PageNumberPosition, PaperSize, Preset } from "./types";

export interface PaperDimensions {
  /** Portrait width and height in twips. */
  width: number;
  height: number;
  /** How the dialog names the size. */
  label: string;
}

export const PAPER_SIZES: Record<PaperSize, PaperDimensions> = {
  A3: { width: 16838, height: 23811, label: "A3 (297 × 420 mm)" },
  A4: { width: 11906, height: 16838, label: "A4 (210 × 297 mm)" },
  A5: { width: 8391, height: 11906, label: "A5 (148 × 210 mm)" },
  B5: { width: 9978, height: 14173, label: "B5 (176 × 250 mm)" },
  Letter: { width: 12240, height: 15840, label: "Letter (8.5 × 11 in)" },
  Legal: { width: 12240, height: 20160, label: "Legal (8.5 × 14 in)" },
  Tabloid: { width: 15840, height: 24480, label: "Tabloid (11 × 17 in)" },
  Executive: { width: 10440, height: 15120, label: "Executive (7.25 × 10.5 in)" },
};

export const PAPER_SIZE_IDS = Object.keys(PAPER_SIZES) as PaperSize[];

export const ORIENTATIONS: readonly Orientation[] = ["portrait", "landscape"];

export const PAGE_NUMBER_POSITIONS: readonly PageNumberPosition[] = [
  "none",
  "top-left",
  "top-center",
  "top-right",
  "bottom-left",
  "bottom-center",
  "bottom-right",
];

/** What a page number says when no format is given: the page number alone. */
export const DEFAULT_PAGE_NUMBER_FORMAT = "{page}";

/** The page's width and height in twips, turned when the page is landscape. */
export function pageTwips(page: Preset["page"]): { width: number; height: number } {
  const { width, height } = PAPER_SIZES[page.size];
  return page.orientation === "landscape" ? { width: height, height: width } : { width, height };
}
