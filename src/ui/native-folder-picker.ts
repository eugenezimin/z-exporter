// Opens the system folder dialog through Electron when Obsidian exposes it. Builds of Obsidian
// without Electron's remote module don't, and the dialog then simply hides its Browse button.

import * as electron from "electron";

export type FolderPicker = () => Promise<string | undefined>;

export function nativeFolderPicker(): FolderPicker | undefined {
  const dialog = electron.remote?.dialog;
  if (!dialog) return undefined;
  return async () => {
    const result = await dialog.showOpenDialog({ title: "Export to folder", properties: ["openDirectory", "createDirectory"] });
    return result.canceled ? undefined : result.filePaths[0];
  };
}
