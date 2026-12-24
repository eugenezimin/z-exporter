// Draw.io diagrams as the Drawio plugin (drawio-editor) draws them in reading view. The plugin
// replaces each ![[name.drawio]] embed and each ```drawio code block with an inline SVG drawn by
// draw.io's own viewer, inside a `.drawio-preview`; the export takes that SVG as the picture.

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
