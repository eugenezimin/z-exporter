// Picture sizes shared by every output format.

import type { Image } from "../model/types";

/** "full" stretches pictures that stand alone across the text width; "original" keeps their rendered size. */
export type ImageSizing = "full" | "original";

const PT_PER_PX = 0.75;

/**
 * The size a picture is placed at, in points rounded to whole pixels, or undefined when it can't
 * be placed. A size set in the note wins, then a picture alone in its paragraph fills the box when
 * sizing is "full"; anything else keeps its rendered size. Nothing grows wider than its box.
 */
export function pictureSize(
  image: Image,
  boxWidth: number,
  alone: boolean,
  sizing: ImageSizing,
): { width: number; height: number } | undefined {
  if (!image.data || image.width <= 0 || image.height <= 0) return undefined;
  const fill = alone && !image.sized && sizing === "full";
  const scale = fill ? boxWidth / image.width : Math.min(1, boxWidth / image.width);
  const toWholePixels = (points: number) => Math.max(1, Math.round(points / PT_PER_PX)) * PT_PER_PX;
  return { width: toWholePixels(image.width * scale), height: toWholePixels(image.height * scale) };
}

/** Whether a paragraph holds nothing but pictures and line breaks. */
export function picturesOnly(content: { kind: string }[]): boolean {
  return content.length > 0 && content.every((inline) => inline.kind === "image" || inline.kind === "break");
}
