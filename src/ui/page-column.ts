// Pages of a laid-out document in a scrolling column, each drawn as an SVG only when it comes near
// the visible part of the column, so documents of any length open at once.

import type { ImageUrl } from "../preview/shapes";
import { pageShapes } from "../preview/shapes";
import type { LaidOutDocument } from "../typeset/document";

/** Pages this far outside the visible area are drawn ahead of time, in pixels. */
const DRAW_AHEAD = "600px";

/** The scroller is positioned (see styles.css), so page offsets are measured from its own top. */
export class PageColumn {
  private readonly observer: IntersectionObserver;
  private readonly drawers = new WeakMap<Element, () => void>();
  private pageEls: HTMLElement[] = [];

  constructor(
    /** The scrolling element the pages go into. */
    readonly scroller: HTMLElement,
    private readonly imageUrl: ImageUrl,
  ) {
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          this.observer.unobserve(entry.target);
          this.drawers.get(entry.target)?.();
        }
      },
      { root: scroller, rootMargin: `${DRAW_AHEAD} 0px` },
    );
  }

  /** Replaces the pages, keeping the scroll position. `onClick` receives the index of a clicked page. */
  show(laid: LaidOutDocument, onClick?: (index: number) => void): void {
    const scrollTop = this.scroller.scrollTop;
    this.observer.disconnect();
    this.scroller.empty();
    this.scroller.setCssProps({ "--z-exporter-page-ratio": `${laid.width} / ${laid.height}` });
    this.pageEls = laid.pages.map((page, index) => {
      const pageEl = this.scroller.createDiv({ cls: "z-exporter-preview-page" });
      if (onClick) {
        pageEl.addClass("is-clickable");
        pageEl.setAttr("aria-label", "Click to enlarge");
        pageEl.addEventListener("click", () => onClick(index));
      }
      this.drawers.set(pageEl, () => {
        const svg = pageEl.createSvg("svg", { attr: { viewBox: `0 0 ${laid.width} ${laid.height}` } });
        for (const shape of pageShapes(page.items, this.imageUrl)) {
          const element = svg.createSvg(shape.tag, { attr: shape.attrs });
          if (shape.text !== undefined) element.textContent = shape.text;
        }
      });
      this.observer.observe(pageEl);
      return pageEl;
    });
    this.scroller.scrollTop = scrollTop;
  }

  /** Scrolls so that the page with this index sits where the first page sits before any scrolling. */
  scrollTo(index: number): void {
    const pageEl = this.pageEls[index];
    if (pageEl) this.scroller.scrollTop = pageEl.offsetTop - this.pageEls[0]!.offsetTop;
  }

  /** The index of the page whose area covers the middle of the visible part of the column. */
  currentPage(): number {
    const middle = this.scroller.scrollTop + this.scroller.clientHeight / 2;
    let current = 0;
    this.pageEls.forEach((pageEl, index) => {
      if (pageEl.offsetTop <= middle) current = index;
    });
    return current;
  }

  destroy(): void {
    this.observer.disconnect();
  }
}
