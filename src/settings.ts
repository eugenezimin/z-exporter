import type { ImageSizing } from "./docx/writer";
import type { FontRole } from "./presets/types";

/** Choices the export dialog remembers between exports. */
export interface WordExportSettings {
  presetId: string;
  imageSizing: ImageSizing;
  /** Fonts chosen over the preset's; an empty string keeps the preset font. */
  fonts: Record<FontRole, string>;
  /** Justify body text instead of leaving it left-aligned as in the note. */
  justify: boolean;
}

export const DEFAULT_SETTINGS: WordExportSettings = {
  presetId: "plain",
  imageSizing: "full",
  fonts: { body: "", heading: "", mono: "" },
  justify: false,
};

/** Fills in anything an older saved version of the settings lacks. */
export function loadSettings(saved: Partial<WordExportSettings> | null): WordExportSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    fonts: { ...DEFAULT_SETTINGS.fonts, ...saved?.fonts },
  };
}
