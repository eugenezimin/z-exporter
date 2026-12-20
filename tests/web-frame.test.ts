// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { writeHtml } from "../src/html/writer";
import { PLAIN } from "../src/presets/builtin";
import { framedPage, previewScale } from "../src/preview/web-frame";

describe("framedPage", () => {
  it("sends links to a new window, which the sandboxed frame won't open", () => {
    const html = writeHtml({ title: "t", blocks: [{ kind: "paragraph", content: [{ kind: "text", text: "x", marks: { href: "https://e.com" } }] }] }, PLAIN, { paged: false });
    const doc = new DOMParser().parseFromString(framedPage(html), "text/html");
    expect(doc.querySelector("head > base")?.getAttribute("target")).toBe("_blank");
    expect(doc.querySelector("a.wx-link")?.getAttribute("href")).toBe("https://e.com");
  });
});

describe("previewScale", () => {
  it("shrinks the imitated window to the room the preview has", () => {
    expect(previewScale(480, 960)).toBe(0.5);
  });

  it("never enlarges, and keeps the real size without a window width", () => {
    expect(previewScale(1200, 960)).toBe(1);
    expect(previewScale(480, undefined)).toBe(1);
    expect(previewScale(0, 960)).toBe(1);
  });
});
