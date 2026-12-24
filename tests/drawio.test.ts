// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { diagramsPending, drawioWebappPath } from "../src/images/drawio";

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

describe("drawioWebappPath", () => {
  it("finds draw.io's own pictures in the Drawio plugin's offline copy", () => {
    expect(drawioWebappPath("https://app.diagrams.net/img/lib/mscae/Scheduler%20Job.svg", ".obsidian")).toBe(
      ".obsidian/plugins/drawio-editor/webapp/img/lib/mscae/Scheduler Job.svg",
    );
    expect(drawioWebappPath("https://viewer.diagrams.net/img/lib/a.svg?v=2", ".config")).toBe(".config/plugins/drawio-editor/webapp/img/lib/a.svg");
  });

  it("leaves other hosts, plain HTTP and paths that climb out of the copy to the web", () => {
    expect(drawioWebappPath("https://example.com/img/lib/a.svg", ".obsidian")).toBeUndefined();
    expect(drawioWebappPath("http://app.diagrams.net/img/lib/a.svg", ".obsidian")).toBeUndefined();
    expect(drawioWebappPath("https://app.diagrams.net/img/..%2F..%2Fdata.json", ".obsidian")).toBeUndefined();
    expect(drawioWebappPath("not a url", ".obsidian")).toBeUndefined();
  });
});
