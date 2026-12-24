// Draw.io diagrams as the Drawio plugin (drawio-editor) draws them in reading view. The plugin
// replaces each ![[name.drawio]] embed and each ```drawio code block with an inline SVG drawn by
// draw.io's own viewer, inside a `.drawio-preview`; the export takes that SVG as the picture.

import type { Image } from "../model/types";
import { bytesDataUrl, IMAGE_MIME } from "./images";

/** Elements the Drawio plugin fills with a diagram: file embeds and code blocks. */
const DIAGRAM_HOSTS = ".drawio-embed, .drawio-codeblock";

/** Hosts that serve draw.io's own pictures, such as the icon libraries under /img/lib/. */
const DRAWIO_HOSTS = new Set(["app.diagrams.net", "viewer.diagrams.net", "embed.diagrams.net", "www.draw.io", "app.draw.io"]);

/**
 * Where the Drawio plugin's offline copy of draw.io keeps the picture a draw.io URL points at,
 * relative to the vault, so library icons inline without a network. Undefined for other URLs.
 */
export function drawioWebappPath(url: string, configDir: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== "https:" || !DRAWIO_HOSTS.has(parsed.hostname)) return undefined;
  let path: string;
  try {
    path = decodeURIComponent(parsed.pathname);
  } catch {
    return undefined;
  }
  if (path.split("/").some((segment) => segment === "..")) return undefined;
  return `${configDir}/plugins/drawio-editor/webapp${path}`;
}

/** Whether the Drawio plugin is still drawing a diagram under `root`, which it does asynchronously. */
export function diagramsPending(root: ParentNode): boolean {
  return Array.from(root.querySelectorAll(DIAGRAM_HOSTS)).some((host) => !host.querySelector(".drawio-preview svg, .drawio-error"));
}

const PX_TO_PT = 0.75;

/**
 * Whether an element is a diagram for the walker to take whole: an embed or code block the
 * Drawio plugin drew into, or a ![[name.drawio]] embed nothing drew, as when the plugin is off.
 */
export function isDiagram(el: Element): boolean {
  if (el.classList.contains("drawio-embed") || el.classList.contains("drawio-codeblock")) return true;
  return el.classList.contains("internal-embed") && /\.drawio$/i.test(embedPath(el));
}

/**
 * The diagram in `host` as a picture holding a self-contained SVG, sized as reading view showed
 * it. A diagram that wasn't drawn becomes a picture without a source, which exports as missing.
 */
export function diagramImage(host: Element): Image {
  const name = diagramName(host);
  const sized = host.hasAttribute("width");
  const svg = host.querySelector(".drawio-preview svg");
  if (!svg) return { kind: "image", src: "", alt: name, width: 0, height: 0, sized };

  // The plugin gives the SVG its natural size in pixels; reading view may show it smaller.
  const rect = svg.getBoundingClientRect();
  const naturalWidth = Number.parseFloat(svg.getAttribute("width") ?? "") || rect.width;
  const naturalHeight = Number.parseFloat(svg.getAttribute("height") ?? "") || rect.height;
  if (!(naturalWidth > 0 && naturalHeight > 0)) return { kind: "image", src: "", alt: name, width: 0, height: 0, sized };
  const width = rect.width > 0 ? rect.width : naturalWidth;
  const height = (width * naturalHeight) / naturalWidth;
  return {
    kind: "image",
    src: bytesDataUrl(new TextEncoder().encode(standaloneSvg(svg, naturalWidth, naturalHeight)), IMAGE_MIME.svg),
    alt: name,
    width: width * PX_TO_PT,
    height: height * PX_TO_PT,
    sized,
  };
}

/**
 * The SVG as a file of its own, at its natural size. draw.io writes colors as light-dark(light,
 * dark) pairs and the plugin follows a dark Obsidian theme, so the light scheme is set outright.
 */
function standaloneSvg(svg: Element, width: number, height: number): string {
  const copy = svg.cloneNode(true) as Element;
  copy.setAttribute("width", String(width));
  copy.setAttribute("height", String(height));
  if (!copy.hasAttribute("viewBox")) copy.setAttribute("viewBox", `0 0 ${width} ${height}`);
  copy.removeAttribute("class");
  const style = (copy.getAttribute("style") ?? "").trim().replace(/;?$/, "");
  copy.setAttribute("style", style === "" ? "color-scheme: light" : `${style}; color-scheme: light`);
  return new XMLSerializer().serializeToString(copy);
}

/** A diagram's name for its alt text: the embed's own alt text, or its file name. */
function diagramName(host: Element): string {
  const alt = host.getAttribute("alt")?.trim() ?? "";
  // Obsidian puts a size such as ![[a.drawio|400]] into alt as well as width.
  if (alt !== "" && !/^\d+(x\d+)?$/.test(alt)) return alt;
  const file = embedPath(host).split("/").pop() ?? "";
  return file.replace(/\.drawio$/i, "") || "Diagram";
}

/** The file an embed points at, without its "#page" part. */
function embedPath(el: Element): string {
  const src = el.getAttribute("src") ?? "";
  const hash = src.indexOf("#");
  return hash === -1 ? src : src.slice(0, hash);
}
