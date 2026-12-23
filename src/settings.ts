import type { ImageSizing } from "./layout/pictures";
import { EXPORT_FORMATS, type ExportFormat } from "./export/destination";
import { emptyDestinations, type RememberedDestinations } from "./export/remembered";
import { DEFAULT_PAGE_NUMBER_FORMAT, ORIENTATIONS, PAGE_NUMBER_POSITIONS, PAPER_SIZE_IDS } from "./presets/page";
import type { FontRole, Orientation, PageNumberPosition, PaperSize } from "./presets/types";

/** Who draws the PDF: Z-Exporter's own layout and writer, or Chrome (the Chromium inside Obsidian). */
export type PdfEngine = "builtin" | "chrome";

export const PDF_ENGINES: readonly PdfEngine[] = ["builtin", "chrome"];

/** Choices the export dialog remembers between exports. */
export interface ZExporterSettings {
  format: ExportFormat;
  pdfEngine: PdfEngine;
  presetId: string;
  imageSizing: ImageSizing;
  /** Fonts chosen over the preset's; an empty string keeps the preset font. */
  fonts: Record<FontRole, string>;
  /** Justify body text instead of leaving it left-aligned as in the note. */
  justify: boolean;
  /** Paper chosen over the preset's; an empty string keeps the preset's paper. */
  paperSize: PaperSize | "";
  orientation: Orientation;
  /** Lays an HTML export out on the page, as a sheet of paper; off, it fills the browser window. */
  htmlPageSizing: boolean;
  /** Where page numbers go on paged exports; "none" leaves pages unnumbered. */
  pageNumberPosition: PageNumberPosition;
  /** What each page number says, with {page} and {total} standing for the page and the page count. */
  pageNumberFormat: string;
  /** Destinations picked on purpose, offered again for the same note or folder. */
  destinations: RememberedDestinations;
}

export const DEFAULT_SETTINGS: ZExporterSettings = {
  format: "docx",
  pdfEngine: "builtin",
  presetId: "plain",
  imageSizing: "full",
  fonts: { body: "", heading: "", mono: "" },
  justify: false,
  paperSize: "",
  orientation: "portrait",
  htmlPageSizing: true,
  pageNumberPosition: "none",
  pageNumberFormat: DEFAULT_PAGE_NUMBER_FORMAT,
  destinations: emptyDestinations(),
};

/** Fills in settings missing from the saved data. */
export function loadSettings(saved: Partial<ZExporterSettings> | null): ZExporterSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    // A value this version no longer offers falls back to the default.
    format: EXPORT_FORMATS.includes(saved?.format as ExportFormat) ? saved!.format! : DEFAULT_SETTINGS.format,
    pdfEngine: PDF_ENGINES.includes(saved?.pdfEngine as PdfEngine) ? saved!.pdfEngine! : DEFAULT_SETTINGS.pdfEngine,
    paperSize: PAPER_SIZE_IDS.includes(saved?.paperSize as PaperSize) ? saved!.paperSize! : DEFAULT_SETTINGS.paperSize,
    orientation: ORIENTATIONS.includes(saved?.orientation as Orientation) ? saved!.orientation! : DEFAULT_SETTINGS.orientation,
    htmlPageSizing: typeof saved?.htmlPageSizing === "boolean" ? saved.htmlPageSizing : DEFAULT_SETTINGS.htmlPageSizing,
    pageNumberPosition: PAGE_NUMBER_POSITIONS.includes(saved?.pageNumberPosition as PageNumberPosition)
      ? saved!.pageNumberPosition!
      : DEFAULT_SETTINGS.pageNumberPosition,
    pageNumberFormat: typeof saved?.pageNumberFormat === "string" ? saved.pageNumberFormat : DEFAULT_SETTINGS.pageNumberFormat,
    fonts: { ...DEFAULT_SETTINGS.fonts, ...saved?.fonts },
    destinations: {
      notes: { ...saved?.destinations?.notes },
      folders: { ...saved?.destinations?.folders },
    },
  };
}
