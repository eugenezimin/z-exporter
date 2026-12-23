// Applies the export dialog's choices on top of a preset, so the compilers and the writer only
// ever see one finished preset.

import { DEFAULT_PAGE_NUMBER_FORMAT } from "./page";
import type { FontRole, Orientation, PageNumberPosition, PaperSize, Preset } from "./types";

export interface PresetCustomization {
  /** Fonts to use instead of the preset's; empty or missing roles keep the preset font. */
  fonts?: Partial<Record<FontRole, string>>;
  /** Justify body text instead of leaving it as the note has it. */
  justify?: boolean;
  /** Paper to use instead of the preset's; empty keeps the preset's paper. */
  paperSize?: PaperSize | "";
  /** Turns the page; the preset's margins stay with the top, right, bottom and left of the turned page. */
  orientation?: Orientation;
  /** Where page numbers go; missing keeps the preset's choice. */
  pageNumberPosition?: PageNumberPosition;
  /** What each page number says; an empty format means the number alone. */
  pageNumberFormat?: string;
}

export function customizePreset(preset: Preset, customization: PresetCustomization): Preset {
  const fonts = { ...preset.fonts };
  for (const [role, font] of Object.entries(customization.fonts ?? {}) as [FontRole, string | undefined][]) {
    const name = font?.trim();
    if (name) fonts[role] = name;
  }
  return {
    ...preset,
    fonts,
    page: {
      ...preset.page,
      size: customization.paperSize || preset.page.size,
      orientation: customization.orientation ?? preset.page.orientation,
    },
    body: { ...preset.body, align: customization.justify ? "justify" : preset.body.align },
    pageNumbers: {
      ...preset.pageNumbers,
      position: customization.pageNumberPosition ?? preset.pageNumbers.position,
      format:
        customization.pageNumberFormat === undefined
          ? preset.pageNumbers.format
          : customization.pageNumberFormat.trim() || DEFAULT_PAGE_NUMBER_FORMAT,
    },
  };
}
