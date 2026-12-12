// Measures text with a font's own glyph widths, the numbers Word and the PDF writer lay text out by.

import type { MeasureText } from "../compile/measure";
import type { SfntFont } from "./sfnt";

/** Width of `text` in points when set in `font` at `size` points, without kerning, as Word sets it. */
export function textWidth(font: SfntFont, text: string, size: number): number {
  let units = 0;
  for (const char of text) units += font.advance(font.glyphFor(char.codePointAt(0)!));
  return (units * size) / font.unitsPerEm;
}

/**
 * A measurer that uses loaded fonts for the families it knows, matched without regard to case,
 * and hands any other family to `fallback`.
 */
export function fontMeasurer(fonts: ReadonlyMap<string, SfntFont>, fallback: MeasureText): MeasureText {
  const byFamily = new Map([...fonts].map(([family, font]) => [family.trim().toLowerCase(), font]));
  return (text, family, size) => {
    const font = byFamily.get(family.trim().toLowerCase());
    return font ? textWidth(font, text, size) : fallback(text, family, size);
  };
}
