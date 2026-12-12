// Turns a laid-out page into the shapes of an SVG drawing, placed exactly where the built-in PDF
// writer draws them, so the export dialog can preview the pages. Text is drawn with the installed
// fonts the layout measured, and each run is held to the width the layout gave it.

import type { SfntFont } from "../fonts/sfnt";
import type { Image } from "../model/types";
import { formatNumber as n } from "../pdf/objects";
import type { PageItem } from "../typeset/paginate";
import type { FaceChoice, Line } from "../typeset/types";

export interface Shape {
  tag: "rect" | "line" | "text" | "image";
  attrs: Record<string, string>;
  /** The characters of a text shape. */
  text?: string;
}

/** Where a picture's bytes can be shown from, or undefined to leave it out. */
export type ImageUrl = (image: Image) => string | undefined;

/**
 * SVG drops spaces at the start and end of a text element, where runs of different styles meet, so
 * spaces are drawn as no-break spaces, which are as wide and never collapse.
 */
const keepSpaces = (text: string) => text.replace(/ /g, "\u00a0");

function isSfnt(font: FaceChoice["font"]): font is SfntFont {
  return "names" in font;
}

/** The CSS font properties that pick the face, or let the browser fake bold and italic as the PDF does. */
function fontAttrs(face: FaceChoice): Record<string, string> {
  const font = face.font;
  const family = isSfnt(font) ? `"${font.names.family.replace(/"/g, "")}", sans-serif` : "sans-serif";
  const weight = face.syntheticBold ? 700 : isSfnt(font) ? font.weight : 400;
  const italic = face.syntheticItalic || (isSfnt(font) && font.italic);
  return { "font-family": family, "font-weight": String(weight), "font-style": italic ? "italic" : "normal" };
}

function rect(x: number, y: number, width: number, height: number, color: string): Shape {
  return { tag: "rect", attrs: { x: n(x), y: n(y), width: n(width), height: n(height), fill: `#${color}` } };
}

function lineShapes(line: Line, x: number, top: number, imageUrl: ImageUrl): Shape[] {
  const baseline = top + line.baseline;
  const shapes: Shape[] = [];
  // Backgrounds go under the text, underlines and strikethroughs over it.
  for (const decoration of line.decorations) {
    if (decoration.kind !== "background") continue;
    shapes.push(rect(x + decoration.x, baseline - decoration.ascent!, decoration.width, decoration.ascent! + decoration.descent!, decoration.color!));
  }
  for (const fragment of line.fragments) {
    if (fragment.kind === "image") {
      const href = imageUrl(fragment.image as Image);
      if (!href) continue;
      shapes.push({
        tag: "image",
        attrs: { href, x: n(x + fragment.x), y: n(baseline - fragment.height), width: n(fragment.width), height: n(fragment.height), preserveAspectRatio: "none" },
      });
      continue;
    }
    const attrs: Record<string, string> = {
      x: n(x + fragment.x),
      y: n(baseline),
      "font-size": n(fragment.size),
      fill: `#${fragment.color}`,
      ...fontAttrs(fragment.face),
    };
    if (fragment.text.length > 1 && fragment.width > 0) {
      attrs.textLength = n(fragment.width);
      attrs.lengthAdjust = "spacing";
    }
    shapes.push({ tag: "text", attrs, text: keepSpaces(fragment.text) });
  }
  for (const decoration of line.decorations) {
    if (decoration.kind !== "underline" && decoration.kind !== "strike") continue;
    shapes.push(rect(x + decoration.x, baseline - decoration.y! - decoration.thickness! / 2, decoration.width, decoration.thickness!, decoration.color!));
  }
  return shapes;
}

/** The shapes of one page, in points from its top-left corner, in drawing order. */
export function pageShapes(items: readonly PageItem[], imageUrl: ImageUrl): Shape[] {
  const shapes: Shape[] = [];
  for (const item of items) {
    if (item.kind === "rect") shapes.push(rect(item.x, item.y, item.width, item.height, item.color));
    else if (item.kind === "stroke") {
      shapes.push({
        tag: "line",
        attrs: { x1: n(item.x1), y1: n(item.y1), x2: n(item.x2), y2: n(item.y2), stroke: `#${item.color}`, "stroke-width": n(item.width) },
      });
    } else if (item.kind === "line") shapes.push(...lineShapes(item.line, item.x, item.y, imageUrl));
  }
  return shapes;
}
