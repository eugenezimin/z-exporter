// A web page shown in the export dialog: the very HTML an export saves, in a frame that is laid out
// as a browser window of a chosen width and then scaled down to fit the preview, so the page
// wraps as it would in that window. The enlarged view shows it at its real size instead.

import { ExtraButtonComponent, Modal, type App } from "obsidian";
import { framedPage, previewScale } from "../preview/web-frame";

export class WebPageView {
  private readonly frame: HTMLIFrameElement;
  private readonly resize: ResizeObserver;

  constructor(
    /** The element the frame fills; see styles.css. */
    readonly el: HTMLElement,
    /** The window width to lay the page out at, or undefined for the element's own width. */
    private readonly windowWidth?: number,
  ) {
    // Scripts stay off, as the page has none; the same origin only lets the scroll position be kept.
    this.frame = el.createEl("iframe", { attr: { sandbox: "allow-same-origin", title: "Preview of the web page" } });
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(el);
  }

  /** Replaces the page, keeping the scroll position. */
  show(html: string): void {
    const scrollY = this.frame.contentWindow?.scrollY ?? 0;
    this.frame.addEventListener("load", () => this.frame.contentWindow?.scrollTo(0, scrollY), { once: true });
    this.frame.srcdoc = framedPage(html);
  }

  destroy(): void {
    this.resize.disconnect();
  }

  private fit(): void {
    this.el.setCssProps({ "--z-exporter-web-scale": String(previewScale(this.el.clientWidth, this.windowWidth)) });
  }
}

/** The web page at its real size, filling most of the window. */
export class WebPageZoomModal extends Modal {
  private view?: WebPageView;

  constructor(
    app: App,
    private readonly title: string,
    private readonly html: string,
  ) {
    super(app);
  }

  override onOpen(): void {
    this.modalEl.addClass("z-exporter-zoom");
    this.titleEl.setText(`${this.title}: web page`);
    this.view = new WebPageView(this.contentEl.createDiv({ cls: "z-exporter-preview-web" }));
    this.view.show(this.html);
  }

  override onClose(): void {
    this.view?.destroy();
    this.contentEl.empty();
  }
}

/** Adds the button that opens the enlarged view to a small preview. */
export function addEnlargeButton(view: WebPageView, onClick: () => void): void {
  new ExtraButtonComponent(view.el.createDiv({ cls: "z-exporter-enlarge" }))
    .setIcon("maximize-2")
    .setTooltip("Enlarge")
    .onClick(onClick);
}
