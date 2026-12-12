// Finds a font for characters the chosen font lacks, as Word substitutes them from other fonts.

export interface GlyphSource {
  glyphFor(codePoint: number): number;
}

export interface FontRun {
  /** Index into the fonts the text was split across; 0 is the chosen font. */
  font: number;
  text: string;
}

/** Widely installed fonts with broad coverage, tried in order after the chosen font. */
export const FALLBACK_FAMILIES: Record<string, string[]> = {
  darwin: ["Helvetica Neue", "Arial Unicode MS", "Apple Symbols", "Menlo"],
  win32: ["Segoe UI", "Segoe UI Symbol", "Arial Unicode MS", "Microsoft Sans Serif"],
  linux: ["DejaVu Sans", "Noto Sans", "Liberation Sans"],
};

const COMBINING_MARK = /\p{M}/u;

/**
 * Splits text into runs by the first font that has each character. Combining marks stay with the
 * character they modify when that font has them, and characters no font has stay with the chosen
 * font, which draws its missing-glyph box for them.
 */
export function splitByCoverage(text: string, fonts: readonly GlyphSource[]): FontRun[] {
  const runs: FontRun[] = [];
  const has = (font: number, code: number) => fonts[font]!.glyphFor(code) !== 0;
  for (const char of text) {
    const code = char.codePointAt(0)!;
    const previous = runs.at(-1);
    let font: number;
    if (previous && COMBINING_MARK.test(char) && has(previous.font, code)) {
      font = previous.font;
    } else {
      const found = fonts.findIndex((_, index) => has(index, code));
      font = found < 0 ? 0 : found;
    }
    if (previous && previous.font === font) previous.text += char;
    else runs.push({ font, text: char });
  }
  return runs;
}
