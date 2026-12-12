// The small part of Electron that the folder picker uses. Electron itself is provided by Obsidian
// at run time, so its full type package isn't a dependency of the plugin.
declare module "electron" {
  interface OpenDialogResult {
    canceled: boolean;
    filePaths: string[];
  }

  interface Dialog {
    showOpenDialog(options: { properties: string[]; title?: string }): Promise<OpenDialogResult>;
  }

  /** Only present where Obsidian enables Electron's remote module. */
  export const remote: { dialog?: Dialog } | undefined;
}
