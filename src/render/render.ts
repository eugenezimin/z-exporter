// Renders a note with Obsidian's own renderer into an offscreen container, so wikilinks, callouts,
// embeds and other plugins' post-processors produce exactly what reading view shows.

import { Component, loadPrism, MarkdownRenderer, type App } from "obsidian";
import { diagramsPending } from "../images/drawio";
import { waitUntil } from "../util/async";

/** Rendering is complete once the DOM has been quiet this long. */
const QUIET_MS = 250;
/** Upper bound for asynchronous post-processors such as diagram renderers. */
const MAX_WAIT_MS = 5000;
/** Upper bound for pictures to finish loading, after which they're measured as they are. */
const IMAGE_WAIT_MS = 10000;
/**
 * Upper bound for Drawio diagrams to finish drawing. The plugin gives up on a diagram after five
 * seconds of its own, so this only matters when it never answers; such diagrams export as missing.
 */
const DIAGRAM_WAIT_MS = 15000;
const DIAGRAM_POLL_MS = 100;

/** The part of Prism the export uses to highlight code blocks. */
interface Prism {
  languages: Record<string, unknown>;
  highlightElement(element: Element): void;
}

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

  // The container stays in the document so layout and computed styles work, but off screen;
  // styles.css places it, and its width is the text width of the page.
  const root = activeDocument.body.createDiv({ cls: "markdown-preview-view markdown-rendered z-exporter-offscreen" });
  root.setCssProps({ "--z-exporter-text-width": `${widthPoints}pt` });

  const dispose = () => {
    component.unload();
    root.remove();
  };

  try {
    // Obsidian highlights code blocks with Prism, which it loads on first use. Loading it up front
    // has the blocks highlighted before the render settles; without it, code exports uncolored.
    const prism = (await loadPrism().catch(() => undefined)) as Prism | undefined;
    await MarkdownRenderer.render(app, markdown, root, sourcePath, component);
    await settle(root);
    await diagramsDrawn(root);
    if (prism) highlightCode(root, prism);
    await imagesLoaded(root);
    return { root, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}

/** Highlights the code blocks Obsidian left plain, in languages Prism knows. */
function highlightCode(root: HTMLElement, prism: Prism): void {
  for (const code of Array.from(root.querySelectorAll("pre > code"))) {
    const language = /(?:^|\s)language-(\S+)/.exec(code.className)?.[1];
    if (language && typeof prism.languages[language] === "object" && !code.querySelector(".token")) prism.highlightElement(code);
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
 * Waits until the Drawio plugin has drawn every diagram or given up on it. A large diagram can
 * keep the plugin busy past the quiet period that ends `settle`, and the walk would miss it.
 */
async function diagramsDrawn(root: HTMLElement): Promise<void> {
  await waitUntil(() => Promise.resolve(!diagramsPending(root)), {
    intervalMs: DIAGRAM_POLL_MS,
    timeoutMs: DIAGRAM_WAIT_MS,
    message: "Drawio diagrams did not finish drawing",
  }).catch((error: unknown) => console.warn("Z-Exporter:", error));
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
