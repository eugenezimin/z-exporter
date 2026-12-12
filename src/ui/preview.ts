// The preview beside the export dialog's choices: the note laid out by the built-in engine with
// the chosen preset, page, fonts and picture sizing, one page under another. The note is prepared
// once for each text width, and pages are drawn only as they scroll into view, so long notes and
// quick changes of mind stay fast.

import type { App, TFile } from "obsidian";
import { textWidthPoints } from "../compile/word";
import { prepareNote, type PreparedNote } from "../export/export-note";
import type { ImageSizing } from "../layout/pictures";
import type { Image, ImageData } from "../model/types";
import { systemFontSource } from "../pdf/system-font-source";
import type { Preset } from "../presets/types";
import { pageShapes } from "../preview/shapes";
import { layoutDocument, type LaidOutDocument } from "../typeset/document";

const MIME: Record<ImageData["type"], string> = { png: "image/png", jpg: "image/jpeg", gif: "image/gif", bmp: "image/bmp" };
/** The browser shows every format the model holds, so nothing needs converting for the preview. */
const KEEP = new Set<ImageData["type"]>(["png", "jpg", "gif", "bmp"]);
/** Pages this far outside the visible area are drawn ahead of time, in pixels. */
const DRAW_AHEAD = "600px";

export class ExportPreview {
  private readonly pagesEl: HTMLElement;
  private readonly statusEl: HTMLElement;
  private readonly observer: IntersectionObserver;
  private readonly drawers = new WeakMap<Element, () => void>();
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
    this.pagesEl = root.createDiv({ cls: "z-exporter-preview-pages" });
    this.statusEl = root.createDiv({ cls: "z-exporter-preview-status", text: "Preparing the preview…" });
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          this.observer.unobserve(entry.target);
          this.drawers.get(entry.target)?.();
        }
      },
      { root: this.pagesEl, rootMargin: `${DRAW_AHEAD} 0px` },
    );
  }

  /** Lays the note out again with new choices, once `delay` milliseconds pass without another change. */
  update(preset: Preset, imageSizing: ImageSizing, delay = 0): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.show(preset, imageSizing), delay);
  }

  destroy(): void {
    window.clearTimeout(this.timer);
    this.generation += 1;
    this.observer.disconnect();
    for (const url of this.urls.values()) URL.revokeObjectURL(url);
    this.urls.clear();
  }

  private async show(preset: Preset, imageSizing: ImageSizing): Promise<void> {
    const generation = ++this.generation;
    const current = () => generation === this.generation;
    try {
      const { model } = await this.prepared(textWidthPoints(preset));
      const { fonts } = await systemFontSource([preset.fonts.body, preset.fonts.heading, preset.fonts.mono]);
      if (!current()) return;
      const laid = layoutDocument(model, preset, fonts, { imageSizing });
      this.draw(laid);
      this.statusEl.setText(laid.pages.length === 1 ? "1 page" : `${laid.pages.length} pages`);
    } catch (error) {
      if (!current()) return;
      console.error("Z-Exporter could not preview the note", error);
      this.statusEl.setText(`No preview: ${error instanceof Error ? error.message : String(error)}`);
    }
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

  /** Replaces the pages, keeping the scroll position, and draws each one as it comes into view. */
  private draw(laid: LaidOutDocument): void {
    const scrollTop = this.pagesEl.scrollTop;
    this.observer.disconnect();
    this.pagesEl.empty();
    this.pagesEl.setCssProps({ "--z-exporter-page-ratio": `${laid.width} / ${laid.height}` });
    for (const page of laid.pages) {
      const pageEl = this.pagesEl.createDiv({ cls: "z-exporter-preview-page" });
      this.drawers.set(pageEl, () => {
        const svg = pageEl.createSvg("svg", { attr: { viewBox: `0 0 ${laid.width} ${laid.height}` } });
        for (const shape of pageShapes(page.items, (image) => this.url(image))) {
          const element = svg.createSvg(shape.tag, { attr: shape.attrs });
          if (shape.text !== undefined) element.textContent = shape.text;
        }
      });
      this.observer.observe(pageEl);
    }
    this.pagesEl.scrollTop = scrollTop;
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
