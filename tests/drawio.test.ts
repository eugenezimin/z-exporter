// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { diagramsPending } from "../src/images/drawio";

function root(html: string): HTMLElement {
  const el = document.createElement("div");
  el.innerHTML = html;
  return el;
}

describe("diagramsPending", () => {
  it("waits for an embed the plugin has claimed but not yet drawn", () => {
    expect(diagramsPending(root(`<p><span class="internal-embed drawio-embed" src="a.drawio"></span></p>`))).toBe(true);
    expect(diagramsPending(root(`<span class="internal-embed drawio-embed"><div class="drawio-preview"><div class="mxgraph"></div></div></span>`))).toBe(true);
  });

  it("is done once every diagram holds a drawing or an error", () => {
    expect(
      diagramsPending(
        root(`
          <span class="internal-embed drawio-embed"><div class="drawio-preview"><svg></svg></div></span>
          <div class="drawio-codeblock"><div class="drawio-preview"><div class="drawio-error">drawio render timed out</div></div></div>
        `),
      ),
    ).toBe(false);
  });

  it("ignores embeds the plugin never claimed, as when it isn't installed", () => {
    expect(diagramsPending(root(`<span class="internal-embed file-embed mod-generic" src="a.drawio"></span>`))).toBe(false);
  });
});
