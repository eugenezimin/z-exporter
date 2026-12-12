import type { ImageSizing } from "./docx/writer";

/** Choices the export dialog remembers between exports. */
export interface WordExportSettings {
  presetId: string;
  imageSizing: ImageSizing;
}

export const DEFAULT_SETTINGS: WordExportSettings = {
  presetId: "plain",
  imageSizing: "full",
};
