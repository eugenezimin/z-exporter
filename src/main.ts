import { Notice, Plugin, TFile } from "obsidian";
import { exportNote } from "./export/export-note";
import { PLAIN } from "./presets/builtin";

export default class WordExportPlugin extends Plugin {
  override async onload(): Promise<void> {
    this.addCommand({
      id: "export-current-note",
      name: "Export current note to Word",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!isMarkdown(file)) return false;
        if (!checking) void this.export(file);
        return true;
      },
    });

    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        if (!isMarkdown(file)) return;
        menu.addItem((item) =>
          item
            .setTitle("Export to Word")
            .setIcon("file-output")
            .onClick(() => void this.export(file)),
        );
      }),
    );
  }

  private async export(file: TFile): Promise<void> {
    const notice = new Notice(`Exporting ${file.basename} to Word…`, 0);
    try {
      const { file: output, missingImages } = await exportNote(this.app, file, PLAIN);
      const skipped = missingImages.length > 0 ? ` (${missingImages.length} picture(s) could not be loaded)` : "";
      notice.setMessage(`Saved ${output.path}${skipped}`);
    } catch (error) {
      console.error("Word export failed", error);
      notice.setMessage(`Word export failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      window.setTimeout(() => notice.hide(), 4000);
    }
  }
}

function isMarkdown(file: unknown): file is TFile {
  return file instanceof TFile && file.extension === "md";
}
