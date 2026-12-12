// The dialog shown before an export: which preset, how to size pictures, and where to save.

import { FileSystemAdapter, Modal, Setting, type App, type TFile } from "obsidian";
import { homedir } from "node:os";
import type { ImageSizing } from "../docx/writer";
import { displayFolder, docxFileName, resolveDestination, type Destination } from "../export/destination";
import { destinationExists, noteFolder } from "../export/export-note";
import { BUILTIN_PRESETS } from "../presets/builtin";
import type { WordExportSettings } from "../settings";
import { FolderSuggest } from "./folder-suggest";
import { nativeFolderPicker } from "./native-folder-picker";

export interface ExportChoice {
  presetId: string;
  imageSizing: ImageSizing;
  destination: Destination;
}

const SIZING_LABELS: Record<ImageSizing, string> = {
  full: "Full width",
  original: "Original size",
};

export function vaultBasePath(app: App): string {
  return app.vault.adapter instanceof FileSystemAdapter ? app.vault.adapter.getBasePath() : "";
}

export class ExportModal extends Modal {
  private presetId: string;
  private imageSizing: ImageSizing;
  private folder: string;
  private fileName: string;
  private warningEl!: HTMLElement;

  constructor(
    app: App,
    private readonly file: TFile,
    settings: WordExportSettings,
    private readonly onSubmit: (choice: ExportChoice) => void,
  ) {
    super(app);
    this.presetId = settings.presetId;
    this.imageSizing = settings.imageSizing;
    this.folder = displayFolder(noteFolder(file));
    this.fileName = docxFileName(file.basename);
  }

  override onOpen(): void {
    this.setTitle(`Export “${this.file.basename}” to Word`);
    const { contentEl } = this;

    new Setting(contentEl)
      .setName("Preset")
      .setDesc("The look of the Word document.")
      .addDropdown((dropdown) => {
        for (const preset of BUILTIN_PRESETS) dropdown.addOption(preset.id, preset.name);
        dropdown.setValue(this.presetId).onChange((value) => (this.presetId = value));
      });

    new Setting(contentEl)
      .setName("Pictures")
      .setDesc("Pictures with a size in the note, such as ![[diagram.png|300]], always keep that size.")
      .addDropdown((dropdown) => {
        for (const [value, label] of Object.entries(SIZING_LABELS)) dropdown.addOption(value, label);
        dropdown.setValue(this.imageSizing).onChange((value) => (this.imageSizing = value as ImageSizing));
      });

    const folderSetting = new Setting(contentEl)
      .setName("Folder")
      .setDesc("A vault folder, or an absolute path such as ~/Documents to save outside the vault.")
      .addText((text) => {
        text.setValue(this.folder).onChange((value) => {
          this.folder = value;
          void this.refreshWarning();
        });
        text.inputEl.addClass("word-export-wide-input");
        new FolderSuggest(this.app, text.inputEl);
      });
    const pickFolder = nativeFolderPicker();
    if (pickFolder) {
      folderSetting.addButton((button) =>
        button.setButtonText("Browse…").onClick(async () => {
          const picked = await pickFolder();
          if (!picked) return;
          this.folder = picked;
          const input = folderSetting.controlEl.querySelector("input");
          if (input) input.value = picked;
          void this.refreshWarning();
        }),
      );
    }

    new Setting(contentEl).setName("File name").addText((text) => {
      text.setValue(this.fileName).onChange((value) => {
        this.fileName = value;
        void this.refreshWarning();
      });
      text.inputEl.addClass("word-export-wide-input");
    });

    this.warningEl = contentEl.createDiv({ cls: "mod-warning word-export-warning" });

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
  }

  override onClose(): void {
    this.contentEl.empty();
  }

  private destination(): Destination {
    return resolveDestination(this.folder, this.fileName, vaultBasePath(this.app), homedir());
  }

  private async refreshWarning(): Promise<void> {
    const exists = await destinationExists(this.app, this.destination());
    this.warningEl.setText(exists ? "A file with this name already exists and will be replaced." : "");
  }

  private submit(): void {
    this.close();
    this.onSubmit({ presetId: this.presetId, imageSizing: this.imageSizing, destination: this.destination() });
  }
}
