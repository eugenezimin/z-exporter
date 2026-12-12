// The enlarged view of the preview: the same pages, wide enough to read, opened at the page that
// was clicked. Its title follows the page in view.

import { Modal, type App } from "obsidian";
import type { ImageUrl } from "../preview/shapes";
import type { LaidOutDocument } from "../typeset/document";
import { PageColumn } from "./page-column";

export class PageZoomModal extends Modal {
  private column?: PageColumn;

  constructor(
    app: App,
    private readonly title: string,
    private readonly laid: LaidOutDocument,
    private readonly imageUrl: ImageUrl,
    private readonly start: number,
  ) {
    super(app);
  }

  override onOpen(): void {
    this.modalEl.addClass("z-exporter-zoom");
    const scroller = this.contentEl.createDiv({ cls: "z-exporter-preview-pages" });
    const column = new PageColumn(scroller, this.imageUrl);
    this.column = column;
    column.show(this.laid);
    this.showPage(this.start);
    // The pages have their size once the dialog is laid out.
    window.requestAnimationFrame(() => column.scrollTo(this.start));
    scroller.addEventListener("scroll", () => this.showPage(column.currentPage()), { passive: true });
  }

  override onClose(): void {
    this.column?.destroy();
    this.contentEl.empty();
  }

  private showPage(index: number): void {
    this.titleEl.setText(`${this.title}: page ${index + 1} of ${this.laid.pages.length}`);
  }
}
