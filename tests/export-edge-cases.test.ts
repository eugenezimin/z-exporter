// @vitest-environment jsdom
// Checks that markup Obsidian renders as links, but which shouldn't be clickable in an export,
// stays plain text in every format: tags, footnotes, unsafe targets and anchors without a target.

import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { writeDocx } from "../src/docx/writer";
import { parseFont } from "../src/fonts/sfnt";
import { writeHtml } from "../src/html/writer";
import type { DocumentModel } from "../src/model/types";
import { PLAIN } from "../src/presets/builtin";
import { writePdf } from "../src/pdf/writer";
import { layoutDocument } from "../src/typeset/document";
import type { FaceChoice, FontSource } from "../src/typeset/types";
import { walkBlocks } from "../src/walk/walker";
import { sampleFont } from "./helpers/font-builder";

const measure = () => 10;

function parseExport(html: string): Document {
  return new DOMParser().parseFromString(html, "text/html");
}

function modelFromRendered(html: string): DocumentModel {
  const root = document.createElement("div");
  root.innerHTML = html;
  return { title: "Edge cases", blocks: walkBlocks(root) };
}

/** A font that covers printable ASCII, so the PDF writer can embed any text in these tests. */
function asciiFont(): FaceChoice {
  const codes = Array.from({ length: 95 }, (_, index) => index + 0x20);
  const font = parseFont(
    sampleFont({
      glyphs: [{ advance: 500 }, ...codes.map(() => ({ advance: 500, square: { x: 50, size: 400 } }))],
      cmap: new Map(codes.map((code, index) => [code, index + 1])),
    }),
  );
  return { font, syntheticBold: false, syntheticItalic: false };
}

const face = asciiFont();
const fonts: FontSource = { face: () => face, fallbacks: [] };

describe("export edge cases", () => {
  const model = modelFromRendered(
    [
      '<div class="el-h2"><h2>Tag</h2></div>',
      '<div class="el-p"><p><a class="tag" href="#Tag" data-tag="Tag">#Tag</a> ',
      '<a class="footnote-link" href="#fn-1" data-footnote-id="fnref-1">[1]</a> ',
      '<a class="external-link" href="javascript:alert(1)">script</a> ',
      '<a class="external-link" href="mailto:help@example.com">mail</a> ',
      '<a class="external-link" href="https://example.com/a?b=1&amp;c=2#part">site</a> ',
      '<a class="external-link" href="">empty</a></p></div>',
    ].join(""),
  );

  it("keeps tags, footnotes and unsafe anchors as plain text in HTML", () => {
    const doc = parseExport(writeHtml(model, PLAIN, { measureText: measure, screen: true }));
    const paragraph = doc.querySelector(".wx-doc > p")!;
    const links = [...paragraph.querySelectorAll("a.wx-link")];

    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["mail", "mailto:help@example.com"],
      ["site", "https://example.com/a?b=1&c=2#part"],
    ]);
    expect(paragraph.textContent).toBe("#Tag [1] script mail site empty");
    expect(paragraph.querySelector("a[href='#Tag']")).toBeNull();
    expect(paragraph.querySelector("a[href='#fn-1']")).toBeNull();
    expect(paragraph.querySelector("a[href^='javascript:']")).toBeNull();
    expect(paragraph.querySelector("span.wx-internal")).toBeNull();
    // The tag shares its text with a heading; it still must not become a heading link.
    expect(doc.querySelector("h2")?.id).toBe("tag");
  });

  it("writes tags, footnotes and unsafe anchors as plain runs in Word", async () => {
    const zip = await JSZip.loadAsync(await writeDocx(model, PLAIN, { measureText: measure }));
    const document = (await zip.file("word/document.xml")?.async("string")) ?? "";
    const rels = (await zip.file("word/_rels/document.xml.rels")?.async("string")) ?? "";
    const paragraphs = document.match(/<w:p[^>]*>.*?<\/w:p>/gs) ?? [];
    const paragraph = paragraphs.find((text) => text.includes("#Tag"))!;
    const hyperlinks = [...paragraph.matchAll(/<w:hyperlink ([^>]*)>(.*?)<\/w:hyperlink>/gs)].map((match) => ({
      attrs: match[1]!,
      body: match[2]!,
    }));

    expect(hyperlinks).toHaveLength(2);
    expect(paragraph).toContain('<w:t xml:space="preserve">#Tag [1] script </w:t>');
    expect(paragraph).toContain('<w:t xml:space="preserve"> empty</w:t>');
    expect(hyperlinks[0]!.attrs).toContain('r:id="');
    expect(hyperlinks[0]!.attrs).not.toContain("w:anchor=");
    expect(hyperlinks[0]!.body).toContain(">mail</w:t>");
    // The external fragment stays on the link instead of becoming an internal anchor.
    expect(hyperlinks[1]!.attrs).toContain('w:anchor="part"');
    expect(hyperlinks[1]!.attrs).toContain('r:id="');
    expect(hyperlinks[1]!.body).toContain(">site</w:t>");
    expect(paragraph).not.toContain("javascript:");
    expect(rels).not.toContain("#Tag");
    expect(rels).not.toContain("#fn-1");
    expect(rels).not.toContain("javascript:");
    expect(rels).toContain('Target="mailto:help@example.com"');
    expect(rels).toContain('Target="https://example.com/a?b=1&amp;c=2"');
  });

  it("lays tags and footnotes out without link decorations for the PDF", () => {
    const laid = layoutDocument(model, PLAIN, fonts, { imageSizing: "full" });
    const hrefs = laid.pages
      .flatMap((page) => page.items)
      .flatMap((item) => (item.kind === "line" ? item.line.decorations : []))
      .filter((decoration) => decoration.kind === "link")
      .map((decoration) => decoration.href);

    expect(hrefs).toEqual(["mailto:help@example.com", "https://example.com/a?b=1&c=2#part"]);

    const pdf = Buffer.from(writePdf(laid, { title: "Edge cases" })).toString("latin1");
    expect(pdf.match(/\/Subtype \/Link/g)).toHaveLength(2);
    expect(pdf).toContain("/URI (mailto:help@example.com)");
    expect(pdf).toContain("/URI (https://example.com/a?b=1&c=2#part)");
    expect(pdf).not.toContain("javascript:");
    expect(pdf).not.toContain("#Tag");
    expect(pdf).not.toContain("#fn-1");
  });
});
