// Text measurement for layout decisions Word makes from text width, such as list marker boxes.

/** Width of `text` in points when set in `font` at `size` points. */
export type MeasureText = (text: string, font: string, size: number) => number;

/**
 * A font-independent estimate used where no canvas is available. Digits are tabular in most
 * fonts at about 0.56 em, and the period is about half that.
 */
export const estimateTextWidth: MeasureText = (text, _font, size) =>
  Array.from(text).reduce((width, char) => {
    if (/\d/.test(char)) return width + 0.556 * size;
    if (char === "." || char === ",") return width + 0.278 * size;
    if (char === " ") return width + 0.278 * size;
    return width + 0.6 * size;
  }, 0);
