// Draw.io diagrams as the Drawio plugin (drawio-editor) draws them in reading view. The plugin
// replaces each ![[name.drawio]] embed and each ```drawio code block with an inline SVG drawn by
// draw.io's own viewer, inside a `.drawio-preview`; the export takes that SVG as the picture.

/** Elements the Drawio plugin fills with a diagram: file embeds and code blocks. */
const DIAGRAM_HOSTS = ".drawio-embed, .drawio-codeblock";

/** Whether the Drawio plugin is still drawing a diagram under `root`, which it does asynchronously. */
export function diagramsPending(root: ParentNode): boolean {
  return Array.from(root.querySelectorAll(DIAGRAM_HOSTS)).some((host) => !host.querySelector(".drawio-preview svg, .drawio-error"));
}
