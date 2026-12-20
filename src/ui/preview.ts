// The preview beside the export dialog's choices: the note laid out by the built-in engine with
// the chosen preset, page, fonts and picture sizing, one page under another, and enlarged when a
// page is clicked. The note is prepared once for each text width, and pages are drawn only as they
// scroll into view, so long notes and quick changes of mind stay fast. An HTML page without page
// sizing has no pages, so the preview shows that page itself, as the export will save it.

import type { App, TFile } from "obsidian";
import { textWidthPoints } from "../compile/word";
import { prepareNote, writeHtmlPage, type PreparedNote } from "../export/export-note";
import type { ImageSizing } from "../layout/pictures";
import type { Image, ImageData } from "../model/types";
import { systemFontSource } from "../pdf/system-font-source";
import type { Preset } from "../presets/types";
import { layoutDocument, type LaidOutDocument } from "../typeset/document";
import { PageColumn } from "./page-column";
import { PageZoomModal } from "./page-zoom";
import { PREVIEW_WINDOW_WIDTH } from "../preview/web-frame";
import { addEnlargeButton, WebPageView, WebPageZoomModal } from "./web-page";

const MIME: Record<ImageData["type"], string> = { png: "image/png", jpg: "image/jpeg", gif: "image/gif", bmp: "image/bmp" };
/** The browser shows every format the model holds, so nothing needs converting for the preview. */
const KEEP = new Set<ImageData["type"]>(["png", "jpg", "gif", "bmp"]);

export class ExportPreview {
  private readonly column: PageColumn;
  private readonly web: WebPageView;
  /** The web page last shown, for the enlarged view. */
  private webHtml = "";
  private readonly statusEl: HTMLElement;
  /** Prepared notes by text width in twips, since the note's pictures are measured in that column. */
  private readonly notes = new Map<number, Promise<PreparedNote>>();
  private readonly urls = new Map<Uint8Array, string>();
  /** Counts updates, so a slow layout never replaces the pages of a newer one. */
  private generation = 0;
  private timer: number | undefined;

  constructor(
    parent: HTMLElement,
    private readonly app: App,
    private readonly file: TFile,
  ) {
    const root = parent.createDiv({ cls: "z-exporter-preview" });
    this.column = new PageColumn(root.createDiv({ cls: "z-exporter-preview-pages" }), (image) => this.url(image));
    this.web = new WebPageView(root.createDiv({ cls: "z-exporter-preview-web" }), PREVIEW_WINDOW_WIDTH);
    addEnlargeButton(this.web, () => new WebPageZoomModal(this.app, this.file.basename, this.webHtml).open());
    this.showPages(true);
    this.statusEl = root.createDiv({ cls: "z-exporter-preview-status", text: "Preparing the preview…" });
  }

  /**
   * Lays the note out again with new choices, once `delay` milliseconds pass without another change,
   * on pages or, when `paged` is false, as a web page.
   */
  update(preset: Preset, imageSizing: ImageSizing, paged: boolean, delay = 0): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.show(preset, imageSizing, paged), delay);
  }

  destroy(): void {
    window.clearTimeout(this.timer);
    this.generation += 1;
    this.column.destroy();
    this.web.destroy();
    for (const url of this.urls.values()) URL.revokeObjectURL(url);
    this.urls.clear();
  }

  private async show(preset: Preset, imageSizing: ImageSizing, paged: boolean): Promise<void> {
    const generation = ++this.generation;
    const current = () => generation === this.generation;
    try {
      const { model } = await this.prepared(textWidthPoints(preset));
      if (!paged) {
        const html = await writeHtmlPage(model, preset, imageSizing, false);
        if (!current()) return;
        this.webHtml = html;
        this.web.show(html);
        this.showPages(false);
        this.statusEl.setText("Web page, without page breaks");
        return;
      }
      const { fonts } = await systemFontSource([preset.fonts.body, preset.fonts.heading, preset.fonts.mono]);
      if (!current()) return;
      const laid = layoutDocument(model, preset, fonts, { imageSizing });
      this.column.show(laid, (index) => this.enlarge(laid, index));
      this.showPages(true);
      this.statusEl.setText(laid.pages.length === 1 ? "1 page" : `${laid.pages.length} pages`);
    } catch (error) {
      if (!current()) return;
      console.error("Z-Exporter could not preview the note", error);
      this.statusEl.setText(`No preview: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Shows either the pages or the web page. */
  private showPages(pages: boolean): void {
    this.column.scroller.toggle(pages);
    this.web.el.toggle(!pages);
  }

  private prepared(textWidth: number): Promise<PreparedNote> {
    const key = Math.round(textWidth * 20);
    let note = this.notes.get(key);
    if (!note) {
      note = prepareNote(this.app, this.file, textWidth, KEEP);
      // A failure isn't kept, so the next change tries again.
      note.catch(() => this.notes.delete(key));
      this.notes.set(key, note);
    }
    return note;
  }

  /** Opens the pages wide enough to read, at the page that was clicked. */
  private enlarge(laid: LaidOutDocument, index: number): void {
    new PageZoomModal(this.app, this.file.basename, laid, (image) => this.url(image), index).open();
  }

  private url(image: Image): string | undefined {
    const data = image.data;
    if (!data) return undefined;
    let url = this.urls.get(data.bytes);
    if (!url) {
      url = URL.createObjectURL(new Blob([data.bytes as Uint8Array<ArrayBuffer>], { type: MIME[data.type] }));
      this.urls.set(data.bytes, url);
    }
    return url;
  }
}
