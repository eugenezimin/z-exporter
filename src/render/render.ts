// Renders a note with Obsidian's own renderer into an offscreen container, so wikilinks, callouts,
// embeds and other plugins' post-processors produce exactly what reading view shows.

import { Component, MarkdownRenderer, type App } from "obsidian";

/** Rendering is complete once the DOM has been quiet this long. */
const QUIET_MS = 250;
/** Upper bound for asynchronous post-processors such as diagram renderers. */
const MAX_WAIT_MS = 5000;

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
