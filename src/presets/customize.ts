// Applies the export dialog's choices on top of a preset, so the compilers and the writer only
// ever see one finished preset.

import type { FontRole, Preset } from "./types";

export interface PresetCustomization {
  /** Fonts to use instead of the preset's; empty or missing roles keep the preset font. */
  fonts?: Partial<Record<FontRole, string>>;
  /** Justify body text instead of leaving it as the note has it. */
  justify?: boolean;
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
    body: { ...preset.body, align: customization.justify ? "justify" : preset.body.align },
  };
}
