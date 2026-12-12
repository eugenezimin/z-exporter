import type { MeasureText } from "../compile/measure";

const PX_TO_PT = 0.75;

/** Measures text with the browser's own font engine, using the fonts installed on this machine. */
export function canvasMeasurer(): MeasureText {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) throw new Error("Canvas 2D context is unavailable");
  return (text, font, size) => {
    context.font = `${size}pt "${font}"`;
    return context.measureText(text).width * PX_TO_PT;
  };
}
