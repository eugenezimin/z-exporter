import { AbstractInputSuggest, TFolder, type App } from "obsidian";
import { displayFolder } from "../export/destination";

/** Suggests vault folders while typing a destination. */
export class FolderSuggest extends AbstractInputSuggest<TFolder> {
  constructor(
    app: App,
    private readonly input: HTMLInputElement,
  ) {
    super(app, input);
  }

  protected getSuggestions(query: string): TFolder[] {
    const needle = query.toLowerCase();
    return folders(this.app.vault.getRoot())
      .filter((folder) => displayFolder(folder.path).toLowerCase().includes(needle))
      .slice(0, 50);
  }

  renderSuggestion(folder: TFolder, el: HTMLElement): void {
    el.setText(displayFolder(folder.path));
  }

  override selectSuggestion(folder: TFolder): void {
    this.input.value = displayFolder(folder.path);
    this.input.dispatchEvent(new Event("input"));
    this.close();
  }
}

/** The folder and every folder below it, walking only folders rather than listing every file. */
function folders(root: TFolder): TFolder[] {
  const found: TFolder[] = [root];
  for (const child of root.children) {
    if (child instanceof TFolder) found.push(...folders(child));
  }
  return found;
}
