import { describe, expect, it } from "vitest";
import { inlineSvgImages } from "../src/images/svg";

const PNG = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const ICON = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>');

describe("inlineSvgImages", () => {
  it("writes each linked picture into the SVG once, in its own format", async () => {
    const fetched: string[] = [];
    const svg =
      '<svg><image x="0" xlink:href="https://app.diagrams.net/img/lib/a.svg?v=1&amp;w=2"/>' +
      "<image href='https://example.com/b.png'></image>" +
      '<image xlink:href="https://app.diagrams.net/img/lib/a.svg?v=1&amp;w=2"/></svg>';
    const out = await inlineSvgImages(svg, async (url) => {
      fetched.push(url);
      return url.endsWith(".png") ? PNG : ICON;
    });
    expect(fetched.sort()).toEqual(["https://app.diagrams.net/img/lib/a.svg?v=1&w=2", "https://example.com/b.png"]);
    expect(out).not.toContain("https://");
    expect(out.match(/xlink:href="data:image\/svg\+xml;base64,/g)).toHaveLength(2);
    expect(out).toContain("href='data:image/png;base64,iVBORw0KGgo='");
  });

  it("keeps links it can't fetch or doesn't recognize, and leaves other elements alone", async () => {
    const svg =
      '<svg><a href="https://example.com/page"><text>link</text></a>' +
      '<image href="https://example.com/gone.png"/><image href="https://example.com/page.html"/>' +
      '<image href="data:image/png;base64,AAAA"/></svg>';
    const out = await inlineSvgImages(svg, async (url) => {
      if (url.endsWith("gone.png")) throw new Error("404");
      return new TextEncoder().encode("<html></html>");
    });
    expect(out).toBe(svg);
  });
});
