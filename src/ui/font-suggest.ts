import { AbstractInputSuggest, type App } from "obsidian";
import { systemFonts, type FontFamily } from "../fonts/system-fonts";

/**
 * Suggests installed font families while typing, each shown in its own typeface. The monospace
 * variant lists fixed-width families, and falls back to every family when none match.
 */
export class FontSuggest extends AbstractInputSuggest<FontFamily> {
  constructor(
    app: App,
    private readonly input: HTMLInputElement,
    private readonly monospaceOnly: boolean,
  ) {
    super(app, input);
  }

  protected async getSuggestions(query: string): Promise<FontFamily[]> {
    const needle = query.trim().toLowerCase();
    const matching = (await systemFonts()).filter((font) => font.name.toLowerCase().includes(needle));
    const preferred = this.monospaceOnly ? matching.filter((font) => font.monospace) : matching;
    return (preferred.length > 0 ? preferred : matching).slice(0, 100);
  }

  renderSuggestion(font: FontFamily, el: HTMLElement): void {
    el.setText(font.name);
    el.style.fontFamily = `"${font.name}"`;
  }

  override selectSuggestion(font: FontFamily): void {
    this.input.value = font.name;
    this.input.dispatchEvent(new Event("input"));
    this.close();
  }
}
