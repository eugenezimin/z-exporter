import { Notice, Plugin, TFile } from "obsidian";
import { homedir } from "node:os";
import { resolveDestination } from "./export/destination";
import { exportNote, noteFolder } from "./export/export-note";
import { findPreset } from "./presets/builtin";
import { customizePreset } from "./presets/customize";
import { DEFAULT_SETTINGS, loadSettings, type WordExportSettings } from "./settings";
import { ExportModal, vaultBasePath, type ExportChoice } from "./ui/export-modal";

export default class WordExportPlugin extends Plugin {
  private exportSettings: WordExportSettings = { ...DEFAULT_SETTINGS };

  override async onload(): Promise<void> {
    this.exportSettings = loadSettings((await this.loadData()) as Partial<WordExportSettings> | null);

    this.addCommand({
      id: "export-current-note",
      name: "Export current note to Word…",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!isMarkdown(file)) return false;
        if (!checking) this.openDialog(file);
        return true;
      },
    });

    this.addCommand({
      id: "export-current-note-last-settings",
      name: "Export current note to Word with last settings",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!isMarkdown(file)) return false;
        if (!checking) void this.quickExport(file);
        return true;
      },
    });

    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        if (!isMarkdown(file)) return;
        menu.addItem((item) =>
          item
            .setTitle("Export to Word…")
            .setIcon("file-output")
            .onClick(() => this.openDialog(file)),
        );
      }),
    );
  }

  private openDialog(file: TFile): void {
    new ExportModal(this.app, file, this.exportSettings, (choice) => void this.export(file, choice)).open();
  }

  /** Exports next to the note with the preset and picture sizing used last time. */
  private async quickExport(file: TFile): Promise<void> {
    const destination = resolveDestination(noteFolder(file), file.basename, vaultBasePath(this.app), homedir());
    await this.export(file, { ...this.exportSettings, destination });
  }

  private async export(file: TFile, choice: ExportChoice): Promise<void> {
    const { destination, ...remembered } = choice;
    this.exportSettings = remembered;
    await this.saveData(this.exportSettings);

    const preset = customizePreset(findPreset(choice.presetId), { fonts: choice.fonts, justify: choice.justify });
    const notice = new Notice(`Exporting ${file.basename} to Word with ${preset.name}…`, 0);
    try {
      const { path, missingImages } = await exportNote(this.app, file, {
        preset,
        imageSizing: choice.imageSizing,
        destination,
      });
      const skipped = missingImages.length > 0 ? ` (${missingImages.length} picture(s) could not be loaded)` : "";
      notice.setMessage(`Saved ${path}${skipped}`);
    } catch (error) {
      console.error("Word export failed", error);
      notice.setMessage(`Word export failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      window.setTimeout(() => notice.hide(), 5000);
    }
  }
}

function isMarkdown(file: unknown): file is TFile {
  return file instanceof TFile && file.extension === "md";
}
