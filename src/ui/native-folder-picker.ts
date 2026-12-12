// Opens the system folder dialog through Electron when Obsidian exposes it. Newer Electron builds
// may not, in which case the dialog simply hides its Browse button.

interface OpenDialogResult {
  canceled: boolean;
  filePaths: string[];
}

interface ElectronDialog {
  showOpenDialog(options: { properties: string[]; title?: string }): Promise<OpenDialogResult>;
}

export type FolderPicker = () => Promise<string | undefined>;

export function nativeFolderPicker(): FolderPicker | undefined {
  let dialog: ElectronDialog | undefined;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require("electron") as { remote?: { dialog?: ElectronDialog } };
    dialog = electron.remote?.dialog;
  } catch {
    dialog = undefined;
  }
  if (!dialog) return undefined;
  const picker = dialog;
  return async () => {
    const result = await picker.showOpenDialog({ title: "Export to folder", properties: ["openDirectory", "createDirectory"] });
    return result.canceled ? undefined : result.filePaths[0];
  };
}
