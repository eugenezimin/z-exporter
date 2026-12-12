// Renders a note with Obsidian's own renderer into an offscreen container, so wikilinks, callouts,
// embeds and other plugins' post-processors produce exactly what reading view shows.

import { Component, MarkdownRenderer, type App } from "obsidian";

/** Rendering is complete once the DOM has been quiet this long. */
const QUIET_MS = 250;
/** Upper bound for asynchronous post-processors such as diagram renderers. */
const MAX_WAIT_MS = 5000;
/** Upper bound for pictures to finish loading, after which they're measured as they are. */
const IMAGE_WAIT_MS = 10000;

export interface RenderedNote {
  root: HTMLElement;
  dispose(): void;
}

export async function renderNote(
  app: App,
  markdown: string,
  sourcePath: string,
  widthPoints: number,
): Promise<RenderedNote> {
  const component = new Component();
  component.load();

  // The container stays in the document so layout and computed styles work, but off screen.
  const root = document.body.createDiv({ cls: "markdown-preview-view markdown-rendered word-export-offscreen" });
  root.setCssStyles({
    position: "fixed",
    left: "-100000px",
    top: "0",
    width: `${widthPoints}pt`,
    visibility: "hidden",
    pointerEvents: "none",
  });

  const dispose = () => {
    component.unload();
    root.remove();
  };

  try {
    await MarkdownRenderer.render(app, markdown, root, sourcePath, component);
    await settle(root);
    await imagesLoaded(root);
    return { root, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}

/** Resolves once no mutations have happened for QUIET_MS, or after MAX_WAIT_MS at the latest. */
function settle(root: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    let quietTimer = window.setTimeout(finish, QUIET_MS);
    const hardTimer = window.setTimeout(finish, MAX_WAIT_MS);
    const observer = new MutationObserver(() => {
      window.clearTimeout(quietTimer);
      quietTimer = window.setTimeout(finish, QUIET_MS);
    });
    observer.observe(root, { childList: true, subtree: true, attributes: true, characterData: true });

    function finish() {
      observer.disconnect();
      window.clearTimeout(quietTimer);
      window.clearTimeout(hardTimer);
      resolve();
    }
  });
}

/**
 * Waits until every picture has loaded or failed, so the walker can measure its rendered size.
 * Lazy loading would never start in a hidden container, so pictures are switched to eager first.
 */
async function imagesLoaded(root: HTMLElement): Promise<void> {
  const pending = Array.from(root.querySelectorAll("img"))
    .map((img) => {
      img.loading = "eager";
      if (img.complete) return undefined;
      return new Promise<void>((resolve) => {
        img.addEventListener("load", () => resolve(), { once: true });
        img.addEventListener("error", () => resolve(), { once: true });
      });
    })
    .filter((promise) => promise !== undefined);
  if (pending.length === 0) return;
  await Promise.race([Promise.all(pending), new Promise((resolve) => window.setTimeout(resolve, IMAGE_WAIT_MS))]);
}
