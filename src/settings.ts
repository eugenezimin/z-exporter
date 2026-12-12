import type { ImageSizing } from "./layout/pictures";
import type { ExportFormat } from "./export/destination";
import { emptyDestinations, type RememberedDestinations } from "./export/remembered";
import type { FontRole } from "./presets/types";

/** Choices the export dialog remembers between exports. */
export interface WordExportSettings {
  format: ExportFormat;
  presetId: string;
  imageSizing: ImageSizing;
  /** Fonts chosen over the preset's; an empty string keeps the preset font. */
  fonts: Record<FontRole, string>;
  /** Justify body text instead of leaving it left-aligned as in the note. */
  justify: boolean;
  /** Destinations picked on purpose, offered again for the same note or folder. */
  destinations: RememberedDestinations;
}

export const DEFAULT_SETTINGS: WordExportSettings = {
  format: "docx",
  presetId: "plain",
  imageSizing: "full",
  fonts: { body: "", heading: "", mono: "" },
  justify: false,
  destinations: emptyDestinations(),
};

/** Fills in anything an older saved version of the settings lacks. */
export function loadSettings(saved: Partial<WordExportSettings> | null): WordExportSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    fonts: { ...DEFAULT_SETTINGS.fonts, ...saved?.fonts },
    destinations: {
      notes: { ...saved?.destinations?.notes },
      folders: { ...saved?.destinations?.folders },
    },
  };
}
