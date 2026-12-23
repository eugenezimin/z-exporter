// The dialog shown before an export: which preset, page, fonts, alignment and picture sizing to
// use, and where to save, beside a preview of the pages those choices make.

import { FileSystemAdapter, Modal, Setting, type App, type TFile } from "obsidian";
import { homedir } from "node:os";
import type { ImageSizing } from "../layout/pictures";
import {
  baseFileName,
  displayFolder,
  outputFileName,
  resolveDestination,
  type Destination,
  type ExportFormat,
} from "../export/destination";
import { destinationExists, noteFolder } from "../export/export-note";
import type { DestinationSource, NoteDestination } from "../export/remembered";
import { systemFonts } from "../fonts/system-fonts";
import { BUILTIN_PRESETS, findPreset } from "../presets/builtin";
import { customizePreset } from "../presets/customize";
import { DEFAULT_PAGE_NUMBER_FORMAT, PAGE_NUMBER_POSITIONS, PAPER_SIZE_IDS, PAPER_SIZES } from "../presets/page";
import type { FontRole, Orientation, PageNumberPosition, PaperSize } from "../presets/types";
import type { PdfEngine, ZExporterSettings } from "../settings";
import { FontSuggest } from "./font-suggest";
import { FolderSuggest } from "./folder-suggest";
import { nativeFolderPicker } from "./native-folder-picker";
import { ExportPreview } from "./preview";

export interface ExportChoice {
  format: ExportFormat;
  pdfEngine: PdfEngine;
  presetId: string;
  imageSizing: ImageSizing;
  fonts: Record<FontRole, string>;
  justify: boolean;
  /** An empty string keeps the preset's paper. */
  paperSize: PaperSize | "";
  orientation: Orientation;
  htmlPageSizing: boolean;
  pageNumberPosition: PageNumberPosition;
  pageNumberFormat: string;
  /** The folder and file name as entered, which the plugin remembers. */
  folder: string;
  fileName: string;
  destination: Destination;
}

/** Rows whose fields line up in one column of equal width; see styles.css. */
const FIELD_CLASS = "z-exporter-field";
/** How long typing in a field pauses before the preview follows, in milliseconds. */
const TYPING_PREVIEW_DELAY_MS = 500;

/** Field rows, indented so they sit inside the dialog's sections. */
const SECTION_ROW_CLASS = "z-exporter-section-row";
/** Rows shown greyed out because the current choices make them meaningless; see styles.css. */
const UNAVAILABLE_CLASS = "z-exporter-unavailable";

const PAGE_HINT = "Margins come from the preset.";
const NO_PAGE_HINT = "Not used by an HTML page without page sizing.";

const SOURCE_HINTS: Record<DestinationSource, (folder: string) => string> = {
  note: () => "Remembered from the last export of this note.",
  folder: (folder) => `Remembered from the last export of a note in “${folder}”.`,
  default: () => "",
};

const FONT_FIELDS: { role: FontRole; name: string; monospace: boolean }[] = [
  { role: "body", name: "Text font", monospace: false },
  { role: "heading", name: "Heading font", monospace: false },
  { role: "mono", name: "Monospace font", monospace: true },
];

export const FORMAT_LABELS: Record<ExportFormat, string> = {
  docx: "Word",
  pdf: "PDF",
  html: "HTML",
};

const SIZING_LABELS: Record<ImageSizing, string> = {
  full: "Full width",
  original: "Original size",
};

const ORIENTATION_LABELS: Record<Orientation, string> = {
  portrait: "Portrait",
  landscape: "Landscape",
};

const PAGE_NUMBER_LABELS: Record<PageNumberPosition, string> = {
  none: "None",
  "top-left": "Top left",
  "top-center": "Top center",
  "top-right": "Top right",
  "bottom-left": "Bottom left",
  "bottom-center": "Bottom center",
  "bottom-right": "Bottom right",
};

export function vaultBasePath(app: App): string {
  return app.vault.adapter instanceof FileSystemAdapter ? app.vault.adapter.getBasePath() : "";
}

export class ExportModal extends Modal {
  private format: ExportFormat;
  private pdfEngine: PdfEngine;
  private presetId: string;
  private imageSizing: ImageSizing;
  private fonts: Record<FontRole, string>;
  private justify: boolean;
  private paperSize: PaperSize | "";
  private orientation: Orientation;
  private htmlPageSizing: boolean;
  private pageNumberPosition: PageNumberPosition;
  private pageNumberFormat: string;
  private folder: string;
  private fileName: string;
  private warningEl!: HTMLElement;
  private fontWarningEl!: HTMLElement;
  private readonly fontInputs = new Map<FontRole, HTMLInputElement>();
  private presetPaperOption?: HTMLOptionElement;
  /** Rows that apply to one format only, or to pages only. */
  private engineRow?: HTMLElement;
  private pageSizingRow?: HTMLElement;
  private pageHeading?: Setting;
  private readonly pageRows: Setting[] = [];
  /** The page number format, which means nothing while pages go unnumbered. */
  private numberFormatRow?: Setting;
  private preview?: ExportPreview;

  constructor(
    app: App,
    private readonly file: TFile,
    settings: ZExporterSettings,
    private readonly initial: NoteDestination & { source: DestinationSource },
    private readonly onSubmit: (choice: ExportChoice) => void,
  ) {
    super(app);
    this.format = settings.format;
    this.pdfEngine = settings.pdfEngine;
    this.presetId = settings.presetId;
    this.imageSizing = settings.imageSizing;
    this.fonts = { ...settings.fonts };
    this.justify = settings.justify;
    this.paperSize = settings.paperSize;
    this.orientation = settings.orientation;
    this.htmlPageSizing = settings.htmlPageSizing;
    this.pageNumberPosition = settings.pageNumberPosition;
    this.pageNumberFormat = settings.pageNumberFormat;
    this.folder = initial.folder;
    this.fileName = outputFileName(initial.fileName, this.format);
  }

  override onOpen(): void {
    this.titleEl.setText(`Export “${this.file.basename}”`);
    this.modalEl.addClass("z-exporter-modal");
    const layout = this.contentEl.createDiv({ cls: "z-exporter-layout" });
    this.preview = new ExportPreview(layout, this.app, this.file);
    const contentEl = layout.createDiv({ cls: "z-exporter-form" });
    let fileNameInput: HTMLInputElement | undefined;

    new Setting(contentEl)
      .setClass(FIELD_CLASS)
      .setClass(SECTION_ROW_CLASS)
      .setName("Format")
      .addDropdown((dropdown) => {
        dropdown.addOption("docx", "Word (.docx)").addOption("pdf", "PDF").addOption("html", "HTML");
        dropdown.setValue(this.format).onChange((value) => {
          const wasPaged = this.paged();
          this.format = value as ExportFormat;
          this.fileName = outputFileName(this.fileName, this.format);
          if (fileNameInput) fileNameInput.value = this.fileName;
          this.showFormatRows();
          if (this.paged() !== wasPaged) this.refreshPreview();
          void this.refreshWarning();
        });
      });

    // Only PDFs have a choice of engine.
    this.engineRow = new Setting(contentEl)
      .setClass(FIELD_CLASS)
      .setClass(SECTION_ROW_CLASS)
      .setName("PDF engine")
      .addDropdown((dropdown) =>
        dropdown
          .addOption("builtin", "Built-in")
          .addOption("chrome", "Chrome")
          .setValue(this.pdfEngine)
          .onChange((value) => (this.pdfEngine = value as PdfEngine)),
      ).settingEl;

    // Only HTML can do without pages.
    this.pageSizingRow = new Setting(contentEl)
      .setClass(SECTION_ROW_CLASS)
      .setName("Keep page sizing")
      .setDesc("Off fills the browser window, with no paper size, margins or page breaks.")
      .addToggle((toggle) =>
        toggle.setValue(this.htmlPageSizing).onChange((value) => {
          this.htmlPageSizing = value;
          this.showFormatRows();
          this.refreshPreview();
        }),
      ).settingEl;

    new Setting(contentEl)
      .setClass(FIELD_CLASS)
      .setClass(SECTION_ROW_CLASS)
      .setName("Preset")
      .addDropdown((dropdown) => {
        for (const preset of BUILTIN_PRESETS) dropdown.addOption(preset.id, preset.name);
        dropdown.setValue(this.presetId).onChange((value) => {
          this.presetId = value;
          this.showPresetFonts();
          this.showPresetPaper();
          this.refreshPreview();
        });
      });

    new Setting(contentEl)
      .setClass(FIELD_CLASS)
      .setClass(SECTION_ROW_CLASS)
      .setName("Pictures")
      .setDesc("A size set in the note always wins.")
      .addDropdown((dropdown) => {
        for (const [value, label] of Object.entries(SIZING_LABELS)) dropdown.addOption(value, label);
        dropdown.setValue(this.imageSizing).onChange((value) => {
          this.imageSizing = value as ImageSizing;
          this.refreshPreview();
        });
      });

    new Setting(contentEl)
      .setClass(FIELD_CLASS)
      .setClass(SECTION_ROW_CLASS)
      .setName("Text alignment")
      .setDesc("Applies to body text and lists.")
      .addDropdown((dropdown) =>
        dropdown
          .addOption("as-is", "As in note")
          .addOption("justify", "Justified")
          .setValue(this.justify ? "justify" : "as-is")
          .onChange((value) => {
            this.justify = value === "justify";
            this.refreshPreview();
          }),
      );

    this.pageHeading = new Setting(contentEl).setName("Page").setDesc(PAGE_HINT).setHeading();
    const sizeSetting = new Setting(contentEl)
      .setClass(FIELD_CLASS)
      .setClass(SECTION_ROW_CLASS)
      .setName("Size")
      .addDropdown((dropdown) => {
        dropdown.addOption("", "");
        for (const size of PAPER_SIZE_IDS) dropdown.addOption(size, PAPER_SIZES[size].label);
        this.presetPaperOption = dropdown.selectEl.options[0];
        dropdown.setValue(this.paperSize).onChange((value) => {
          this.paperSize = value as PaperSize | "";
          this.refreshPreview();
        });
      });
    this.showPresetPaper();
    const orientationSetting = new Setting(contentEl)
      .setClass(FIELD_CLASS)
      .setClass(SECTION_ROW_CLASS)
      .setName("Orientation")
      .addDropdown((dropdown) => {
        for (const [value, label] of Object.entries(ORIENTATION_LABELS)) dropdown.addOption(value, label);
        dropdown.setValue(this.orientation).onChange((value) => {
          this.orientation = value as Orientation;
          this.refreshPreview();
        });
      });
    const numbersSetting = new Setting(contentEl)
      .setClass(FIELD_CLASS)
      .setClass(SECTION_ROW_CLASS)
      .setName("Page numbers")
      .addDropdown((dropdown) => {
        for (const position of PAGE_NUMBER_POSITIONS) dropdown.addOption(position, PAGE_NUMBER_LABELS[position]);
        dropdown.setValue(this.pageNumberPosition).onChange((value) => {
          this.pageNumberPosition = value as PageNumberPosition;
          this.showFormatRows();
          this.refreshPreview();
        });
      });
    this.numberFormatRow = new Setting(contentEl)
      .setClass(FIELD_CLASS)
      .setClass(SECTION_ROW_CLASS)
      .setName("Number format")
      .setDesc("{page} is the page, {total} the number of pages.")
      .addText((text) =>
        text
          .setPlaceholder(DEFAULT_PAGE_NUMBER_FORMAT)
          .setValue(this.pageNumberFormat)
          .onChange((value) => {
            this.pageNumberFormat = value;
            this.refreshPreview(TYPING_PREVIEW_DELAY_MS);
          }),
      );
    this.pageRows.push(sizeSetting, orientationSetting, numbersSetting);
    this.showFormatRows();

    new Setting(contentEl).setName("Fonts").setDesc("Empty fields use the preset's fonts.").setHeading();
    for (const field of FONT_FIELDS) {
      new Setting(contentEl).setClass(FIELD_CLASS).setClass(SECTION_ROW_CLASS).setName(field.name).addText((text) => {
        text.setValue(this.fonts[field.role]).onChange((value) => {
          this.fonts[field.role] = value;
          void this.refreshFontWarning();
          this.refreshPreview(TYPING_PREVIEW_DELAY_MS);
        });
        this.fontInputs.set(field.role, text.inputEl);
        new FontSuggest(this.app, text.inputEl, field.monospace);
      });
    }
    this.fontWarningEl = contentEl.createDiv({ cls: "mod-warning z-exporter-warning" });
    this.showPresetFonts();
    void this.refreshFontWarning();

    const destinationHeading = new Setting(contentEl)
      .setName("Destination")
      .setDesc(SOURCE_HINTS[this.initial.source](displayFolder(noteFolder(this.file))))
      .setHeading();
    let folderInput: HTMLInputElement | undefined;
    if (this.initial.source !== "default") {
      destinationHeading.addExtraButton((button) =>
        button
          .setIcon("rotate-ccw")
          .setTooltip("Save next to the note")
          .onClick(() => {
            this.folder = displayFolder(noteFolder(this.file));
            this.fileName = outputFileName(this.file.basename, this.format);
            if (folderInput) folderInput.value = this.folder;
            if (fileNameInput) fileNameInput.value = this.fileName;
            destinationHeading.setDesc("");
            void this.refreshWarning();
          }),
      );
    }
    const folderSetting = new Setting(contentEl)
      .setClass(FIELD_CLASS)
      .setClass(SECTION_ROW_CLASS)
      .setName("Folder")
      .setDesc("A vault folder or an absolute path.")
      .addText((text) => {
        text.setValue(this.folder).onChange((value) => {
          this.folder = value;
          void this.refreshWarning();
        });
        folderInput = text.inputEl;
        new FolderSuggest(this.app, text.inputEl);
      });
    const pickFolder = nativeFolderPicker();
    if (pickFolder) {
      // Leaves room at the end of the field for the icon that sits inside it.
      folderInput?.addClass("z-exporter-with-icon");
      folderSetting.addExtraButton((button) =>
        button.setIcon("folder-open").setTooltip("Browse…").onClick(async () => {
          const picked = await pickFolder();
          if (!picked) return;
          this.folder = picked;
          if (folderInput) folderInput.value = picked;
          void this.refreshWarning();
        }),
      );
    }

    new Setting(contentEl).setClass(FIELD_CLASS).setClass(SECTION_ROW_CLASS).setName("File name").addText((text) => {
      text.setValue(this.fileName).onChange((value) => {
        this.fileName = value;
        void this.refreshWarning();
      });
      fileNameInput = text.inputEl;
    });

    this.warningEl = contentEl.createDiv({ cls: "mod-warning z-exporter-warning" });

    new Setting(contentEl)
      .addButton((button) => button.setButtonText("Cancel").onClick(() => this.close()))
      .addButton((button) =>
        button
          .setButtonText("Export")
          .setCta()
          .onClick(() => this.submit()),
      );

    this.scope.register([], "Enter", (event) => {
      event.preventDefault();
      this.submit();
    });
    void this.refreshWarning();
    this.refreshPreview();
  }

  override onClose(): void {
    this.preview?.destroy();
    this.contentEl.empty();
  }

  /** Shows the pages the current choices make. */
  private refreshPreview(delay = 0): void {
    const preset = customizePreset(findPreset(this.presetId), {
      fonts: this.fonts,
      justify: this.justify,
      paperSize: this.paperSize,
      orientation: this.orientation,
      pageNumberPosition: this.pageNumberPosition,
      pageNumberFormat: this.pageNumberFormat,
    });
    this.preview?.update(preset, this.imageSizing, this.paged(), delay);
  }

  /** Whether the export is laid out on pages, which every format is unless HTML turns them off. */
  private paged(): boolean {
    return this.format !== "html" || this.htmlPageSizing;
  }

  /** Shows the rows that apply to the chosen format, and greys out the page rows when there are no pages. */
  private showFormatRows(): void {
    this.engineRow?.toggle(this.format === "pdf");
    this.pageSizingRow?.toggle(this.format === "html");
    const paged = this.paged();
    this.pageHeading?.setDesc(paged ? PAGE_HINT : NO_PAGE_HINT).settingEl.toggleClass(UNAVAILABLE_CLASS, !paged);
    for (const row of this.pageRows) row.setDisabled(!paged).settingEl.toggleClass(UNAVAILABLE_CLASS, !paged);
    const numbered = paged && this.pageNumberPosition !== "none";
    this.numberFormatRow?.setDisabled(!numbered).settingEl.toggleClass(UNAVAILABLE_CLASS, !numbered);
  }

  /** Shows the selected preset's fonts as placeholders, so an empty field says what it means. */
  private showPresetFonts(): void {
    const preset = findPreset(this.presetId);
    for (const [role, input] of this.fontInputs) input.placeholder = preset.fonts[role];
  }

  /** Names the selected preset's paper in the option that keeps it. */
  private showPresetPaper(): void {
    if (this.presetPaperOption) this.presetPaperOption.text = `As in preset (${findPreset(this.presetId).page.size})`;
  }

  /** Warns about chosen fonts this computer doesn't have, which Word or a browser would replace. */
  private async refreshFontWarning(): Promise<void> {
    const installed = new Set((await systemFonts()).map((font) => font.name.toLowerCase()));
    const missing = Object.values(this.fonts)
      .map((font) => font.trim())
      .filter((font) => font && !installed.has(font.toLowerCase()));
    this.fontWarningEl.setText(
      missing.length > 0
        ? `Not installed on this computer: ${missing.join(", ")}. Word and browsers substitute fonts a reader doesn't have.`
        : "",
    );
  }

  private destination(): Destination {
    return resolveDestination(this.folder, this.fileName, this.format, vaultBasePath(this.app), homedir());
  }

  private async refreshWarning(): Promise<void> {
    const exists = await destinationExists(this.app, this.destination());
    this.warningEl.setText(exists ? "A file with this name already exists and will be replaced." : "");
  }

  private submit(): void {
    this.close();
    this.onSubmit({
      format: this.format,
      pdfEngine: this.pdfEngine,
      presetId: this.presetId,
      imageSizing: this.imageSizing,
      fonts: { ...this.fonts },
      justify: this.justify,
      paperSize: this.paperSize,
      orientation: this.orientation,
      htmlPageSizing: this.htmlPageSizing,
      pageNumberPosition: this.pageNumberPosition,
      pageNumberFormat: this.pageNumberFormat,
      folder: this.folder,
      fileName: baseFileName(this.fileName),
      destination: this.destination(),
    });
  }
}
