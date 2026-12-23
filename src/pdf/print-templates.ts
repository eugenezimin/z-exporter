// Page numbers for PDFs that Chromium prints. Chromium draws its header and footer from small HTML
// templates of its own, filling in elements of the classes pageNumber and totalPages on each page.
// A template sees none of the page's styles, so it carries the number's font, size and color, and
// it spans the whole width of the paper, so it is padded in to the text column's edges.

import { pageNumberLineHeight, pageNumberParts, pageNumberPlace } from "../layout/page-numbers";
import { resolveColor } from "../presets/colors";
import type { Preset } from "../presets/types";

export interface PrintTemplates {
  headerTemplate: string;
  footerTemplate: string;
}

/** Chromium prints its own date and title when a template is empty, so the unused one holds an empty element. */
const EMPTY_TEMPLATE = "<span></span>";

/** Points with at most three decimals. */
const pt = (points: number): string => `${Number(points.toFixed(3))}pt`;

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]!);
}

/** The header and footer templates that print the preset's page numbers, or undefined when there are none. */
export function pageNumberTemplates(preset: Preset): PrintTemplates | undefined {
  const { pageNumbers, fonts, page } = preset;
  const place = pageNumberPlace(pageNumbers.position);
  if (!place) return undefined;
  const [top, right, bottom, left] = page.margins;
  const margin = place.edge === "top" ? top : bottom;
  const text = pageNumberParts(pageNumbers.format)
    .map((part) => (part.kind === "text" ? escapeHtml(part.text) : `<span class="${part.kind === "page" ? "pageNumber" : "totalPages"}"></span>`))
    .join("");
  const style = [
    // Chromium pads its header and footer in from the paper's edges by an amount of its own, so the
    // template's box is pinned to the paper itself, which is the page it is laid out on.
    "position: fixed",
    "left: 0",
    "right: 0",
    `${place.edge}: 0`,
    "box-sizing: border-box",
    `height: ${pt(margin)}`,
    `padding: 0 ${pt(right)} 0 ${pt(left)}`,
    "display: flex",
    "align-items: center",
    `justify-content: ${place.align === "left" ? "flex-start" : place.align === "right" ? "flex-end" : "center"}`,
    `font-family: "${fonts.body.replace(/["\\]/g, "\\$&")}", sans-serif`,
    `font-size: ${pt(pageNumbers.size)}`,
    `line-height: ${pt(pageNumberLineHeight(preset))}`,
    `color: #${resolveColor(preset, pageNumbers.color).toLowerCase()}`,
    "white-space: pre-wrap",
    "-webkit-print-color-adjust: exact",
  ].join("; ");
  const template = `<div style="${escapeHtml(style)}">${text}</div>`;
  return place.edge === "top"
    ? { headerTemplate: template, footerTemplate: EMPTY_TEMPLATE }
    : { headerTemplate: EMPTY_TEMPLATE, footerTemplate: template };
}
