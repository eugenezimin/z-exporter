// Picture sizes shared by every output format.

import type { Image } from "../model/types";
import { pageTwips } from "../presets/page";
import type { Preset } from "../presets/types";

/** "full" stretches pictures that stand alone across the text width; "original" keeps their rendered size. */
export type ImageSizing = "full" | "original";

const PT_PER_PX = 0.75;

/** The room a picture may take: the width of its column and the height a page leaves it. */
export interface PictureBox {
  width: number;
  height: number;
}

/**
 * The tallest picture that fits on an empty page: the height between the margins, less the space
 * around its paragraph and one line of room for the text below the baseline the picture sits on.
 * A table cell also loses its padding and the height of a header row repeated above it.
 */
export function pictureHeightLimit(preset: Preset, inTable = false): number {
  const [top, , bottom] = preset.page.margins;
  const { body, table } = preset;
  const textHeight = pageTwips(preset.page).height / 20 - top - bottom;
  const room = body.spaceBefore + body.spaceAfter + body.size * body.lineHeight;
  const padding = 2 * table.cellPadding[0];
  const headerRow = padding + table.size * table.lineHeight;
  const cell = inTable ? padding + headerRow : 0;
  return Math.max(textHeight - room - cell, 1);
}

/**
 * The size a picture is placed at, in points rounded to whole pixels, or undefined when it can't
 * be placed. A size set in the note wins, then a picture alone in its paragraph fills the box when
 * sizing is "full"; anything else keeps its rendered size. Nothing grows wider than its box, and a
 * picture taller than the page allows shrinks with its proportions kept.
 */
export function pictureSize(
  image: Image,
  box: PictureBox,
  alone: boolean,
  sizing: ImageSizing,
): { width: number; height: number } | undefined {
  if (!image.data || image.width <= 0 || image.height <= 0) return undefined;
  const fill = alone && !image.sized && sizing === "full";
  const widthScale = fill ? box.width / image.width : Math.min(1, box.width / image.width);
  const scale = Math.min(widthScale, box.height / image.height);
  const toWholePixels = (points: number) => Math.max(1, Math.round(points / PT_PER_PX)) * PT_PER_PX;
  return { width: toWholePixels(image.width * scale), height: toWholePixels(image.height * scale) };
}

/** Whether a paragraph holds nothing but pictures and line breaks. */
export function picturesOnly(content: { kind: string }[]): boolean {
  return content.length > 0 && content.every((inline) => inline.kind === "image" || inline.kind === "break");
}
