import { Notice, Plugin, TFile, type TAbstractFile } from "obsidian";
import { homedir } from "node:os";
import { resolveDestination } from "./export/destination";
import { exportNote, noteFolder } from "./export/export-note";
import { forgetRemembered, recallDestination, rememberDestination, renameRemembered } from "./export/remembered";
import { findPreset } from "./presets/builtin";
import { customizePreset } from "./presets/customize";
import { DEFAULT_SETTINGS, loadSettings, type ZExporterSettings } from "./settings";
import { ExportModal, FORMAT_LABELS, vaultBasePath, type ExportChoice } from "./ui/export-modal";

export default class ZExporterPlugin extends Plugin {
  private exportSettings: ZExporterSettings = { ...DEFAULT_SETTINGS };

  override async onload(): Promise<void> {
    this.exportSettings = loadSettings((await this.loadData()) as Partial<ZExporterSettings> | null);

    this.addCommand({
      id: "export-current-note",
      name: "Export current note to Word, PDF or HTML…",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!isMarkdown(file)) return false;
        if (!checking) this.openDialog(file);
        return true;
      },
    });

    this.addCommand({
      id: "export-current-note-last-settings",
      name: "Export current note with last settings",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!isMarkdown(file)) return false;
        if (!checking) void this.quickExport(file);
        return true;
      },
    });

    // Remembered destinations follow notes and folders when they move, and go when they're deleted.
    this.registerEvent(
      this.app.vault.on("rename", (file: TAbstractFile, oldPath: string) => {
        void this.updateDestinations((memory) => renameRemembered(memory, oldPath, file.path));
      }),
    );
    this.registerEvent(
      this.app.vault.on("delete", (file: TAbstractFile) => {
        void this.updateDestinations((memory) => forgetRemembered(memory, file.path));
      }),
    );

    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        if (!isMarkdown(file)) return;
        menu.addItem((item) =>
          item
            .setTitle("Export…")
            .setIcon("file-output")
            .onClick(() => this.openDialog(file)),
        );
      }),
    );
  }

  private async updateDestinations(
    change: (memory: ZExporterSettings["destinations"]) => ZExporterSettings["destinations"],
  ): Promise<void> {
    const destinations = change(this.exportSettings.destinations);
    // Rename and delete events fire for every file, so only write when something changed.
    if (JSON.stringify(destinations) === JSON.stringify(this.exportSettings.destinations)) return;
    this.exportSettings = { ...this.exportSettings, destinations };
    await this.saveData(this.exportSettings);
  }

  private recall(file: TFile) {
    return recallDestination(this.exportSettings.destinations, file.path, noteFolder(file), file.basename);
  }

  private openDialog(file: TFile): void {
    new ExportModal(this.app, file, this.exportSettings, this.recall(file), (choice) => void this.export(file, choice)).open();
  }

  /** Exports with the choices used last time, to the destination remembered for this note or folder. */
  private async quickExport(file: TFile): Promise<void> {
    const { folder, fileName } = this.recall(file);
    const destination = resolveDestination(folder, fileName, this.exportSettings.format, vaultBasePath(this.app), homedir());
    await this.export(file, { ...this.exportSettings, folder, fileName, destination });
  }

  private async export(file: TFile, choice: ExportChoice): Promise<void> {
    const { destination, folder, fileName, ...remembered } = choice;
    this.exportSettings = { ...this.exportSettings, ...remembered };
    await this.saveData(this.exportSettings);

    const preset = customizePreset(findPreset(choice.presetId), choice);
    const title = `Exporting ${file.basename} to ${FORMAT_LABELS[choice.format]} with ${preset.name}`;
    const notice = new Notice(`${title}…`, 0);
    try {
      const { path, missingImages, missingDiagrams, substitutions } = await exportNote(this.app, file, {
        format: choice.format,
        pdfEngine: choice.pdfEngine,
        onStage: (stage) => notice.setMessage(`${title}: ${stage}…`),
        preset,
        imageSizing: choice.imageSizing,
        htmlPageSizing: choice.htmlPageSizing,
        destination,
      });
      const left = [
        ...(missingImages.length > 0 ? [`${missingImages.length} picture(s) could not be loaded`] : []),
        ...(missingDiagrams.length > 0
          ? [`${missingDiagrams.map((name) => `“${name}”`).join(", ")} could not be drawn, so check that the Drawio plugin is on`]
          : []),
      ];
      const skipped = left.length > 0 ? ` (${left.join("; ")})` : "";
      const replaced = substitutions.length > 0 ? `. ${substitutions.join("; ")}.` : "";
      notice.setMessage(`Saved ${path}${skipped}${replaced}`);
      await this.updateDestinations((memory) =>
        rememberDestination(memory, file.path, noteFolder(file), file.basename, { folder, fileName }),
      );
    } catch (error) {
      console.error("Export failed", error);
      notice.setMessage(`Export failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      window.setTimeout(() => notice.hide(), 5000);
    }
  }
}

function isMarkdown(file: unknown): file is TFile {
  return file instanceof TFile && file.extension === "md";
}
