// Turns the document model's inline content into styled runs, with the preset values the Word
// writer uses for the same marks, so both formats style text identically.

import type { Image, Inline, Marks } from "../model/types";
import { resolveColor } from "../presets/colors";
import type { Preset } from "../presets/types";
import type { RunStyle, StyledInline } from "./types";

/** The paragraph's own text style, before any inline marks. */
export interface BaseStyle {
  family: string;
  bold: boolean;
  italic: boolean;
  size: number;
  color: string;
}

export function runStyle(marks: Marks, base: BaseStyle, preset: Preset): RunStyle {
  const style: RunStyle = {
    family: base.family,
    bold: base.bold || (marks.bold ?? false),
    italic: base.italic || (marks.italic ?? false),
    size: base.size,
    color: base.color,
  };
  if (marks.code) {
    style.family = preset.fonts.mono;
    style.size = preset.inlineCode.size;
    style.color = resolveColor(preset, preset.inlineCode.color);
    style.background = resolveColor(preset, preset.inlineCode.background);
  }
  if (marks.href || marks.internalLink) {
    style.color = resolveColor(preset, preset.link.color);
    if (preset.link.underline) style.underline = true;
    if (marks.href) style.href = marks.href;
  }
  // A highlight is direct formatting in Word, so it covers an inline code background.
  if (marks.highlight) style.background = resolveColor(preset, preset.highlight.background);
  if (marks.strike) style.strike = true;
  return style;
}

/** Sizes a picture for its paragraph, or returns undefined to leave it out. */
export type PictureSizer = (image: Image, alone: boolean) => { width: number; height: number } | undefined;

export function styleInlines(inlines: readonly Inline[], base: BaseStyle, preset: Preset, sizePicture: PictureSizer): StyledInline[] {
  const alone = inlines.length > 0 && inlines.every((inline) => inline.kind === "image" || inline.kind === "break");
  const styled: StyledInline[] = [];
  for (const inline of inlines) {
    if (inline.kind === "break") {
      styled.push({ kind: "break" });
    } else if (inline.kind === "image") {
      const size = sizePicture(inline, alone);
      if (size) styled.push({ kind: "image", ...size, image: inline });
    } else {
      styled.push({ kind: "text", text: inline.text, style: runStyle(inline.marks, base, preset) });
    }
  }
  return styled;
}
