import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { writeDocx, type WriteOptions } from "../src/docx/writer";
import { pictureHeightLimit } from "../src/layout/pictures";
import type { Block } from "../src/model/types";
import { PLAIN } from "../src/presets/builtin";
import type { Preset } from "../src/presets/types";

const PNG = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="),
  (c) => c.charCodeAt(0),
);
const text = (value: string, marks = {}) => ({ kind: "text" as const, text: value, marks });

async function bodyOf(blocks: Block[], preset: Preset = PLAIN, options: WriteOptions = {}) {
  const zip = await JSZip.loadAsync(await writeDocx({ title: "t", blocks }, preset, options));
  const xml = (await zip.file("word/document.xml")!.async("string")).replace(/^.*<w:body>|<w:sectPr.*$/gs, "");
  return { xml, zip };
}

describe("code blocks", () => {
  it("become a shaded, bordered one-cell table with one paragraph per line", async () => {
    const { xml } = await bodyOf([{ kind: "code", language: "md", lines: [[{ text: "# Title" }], [{ text: "    indented" }], []] }]);
    expect(xml.match(/<w:tc>/g)).toHaveLength(1);
    expect(xml).toMatch(/<w:shd [^>]*w:fill="F6F8FA"/);
    expect(xml).toMatch(/<w:top w:val="single" w:color="D0D7DE" w:sz="6"\/>/);
    expect(xml.match(/<w:pStyle w:val="CodeBlock"\/>/g)).toHaveLength(3);
    expect(xml).toContain('<w:t xml:space="preserve">    indented</w:t>');
  });

  it("give syntax tokens their character style and leave other code in the block style", async () => {
    const { xml } = await bodyOf([{ kind: "code", language: "js", lines: [[{ text: "let", token: "keyword" }, { text: " x" }]] }]);
    expect(xml).toMatch(/<w:r><w:rPr><w:rStyle w:val="CodeKeyword"\/><\/w:rPr><w:t xml:space="preserve">let<\/w:t><\/w:r>/);
    expect(xml).toMatch(/<w:r><w:t xml:space="preserve"> x<\/w:t><\/w:r>/);
  });

  it("are followed by a spacer as tall as the preset gap", async () => {
    const { xml } = await bodyOf([{ kind: "code", language: "", lines: [[{ text: "x" }]] }]);
    expect(xml).toMatch(/<\/w:tbl><w:p><w:pPr><w:spacing [^>]*w:line="200" w:lineRule="exact"\/>/);
  });
});

describe("tables", () => {
  const table: Block = {
    kind: "table",
    align: [undefined, "right"],
    columnWidths: [100, 200],
    header: [{ content: [text("Name")] }, { content: [text("Value")] }],
    rows: [[{ content: [text("a")] }, { content: [text("1")] }], [{ content: [text("b")] }]],
  };

  it("stretch to the text width keeping the rendered proportions, and repeat the header row", async () => {
    const { xml } = await bodyOf([table]);
    expect(xml).toContain('<w:gridCol w:w="3009"/><w:gridCol w:w="6017"/>');
    expect(xml).toMatch(/<w:trPr><w:tblHeader\/><\/w:trPr>/);
    expect(xml).toMatch(/<w:tblLayout w:type="fixed"\/>/);
  });

  it("shade and embolden the header and align columns", async () => {
    const { xml } = await bodyOf([table]);
    const [header] = xml.match(/<w:tr>.*?<\/w:tr>/s) ?? [];
    expect(header).toMatch(/w:fill="F6F8FA"/);
    expect(header).toMatch(/<w:pStyle w:val="TableHeader"\/>.*Name/s);
    expect(xml).toMatch(/<w:jc w:val="right"\/>.*?>1</s);
  });

  it("fill missing cells so every row has every column", async () => {
    const { xml } = await bodyOf([table]);
    const rows = xml.match(/<w:tr>.*?<\/w:tr>/gs) ?? [];
    expect(rows.map((row) => row.match(/<w:tc>/g)?.length)).toEqual([2, 2, 2]);
  });

  it("keep the rendered widths when the preset sizes tables to their content", async () => {
    const preset = { ...PLAIN, table: { ...PLAIN.table, width: "content" as const } };
    const { xml } = await bodyOf([table], preset);
    expect(xml).toContain('<w:gridCol w:w="2000"/><w:gridCol w:w="4000"/>');
  });

  it("scale measured widths down to the text width", async () => {
    const { xml } = await bodyOf([{ ...table, columnWidths: [600, 300] } as Block]);
    const widths = [...xml.matchAll(/<w:gridCol w:w="(\d+)"\/>/g)].map((m) => Number(m[1]));
    expect(widths[0]! + widths[1]!).toBeLessThanOrEqual(9026 + 1);
    expect(widths[0]! / widths[1]!).toBeCloseTo(2, 1);
  });
});

describe("rules", () => {
  it("become an empty paragraph with a bottom border", async () => {
    const { xml } = await bodyOf([{ kind: "rule" }]);
    expect(xml).toMatch(/<w:pBdr><w:bottom w:val="single" w:color="D0D7DE" w:sz="8" w:space="0"\/><\/w:pBdr>/);
  });
});

describe("images", () => {
  const image = (width: number) => ({
    kind: "image" as const,
    src: "app://x/one.png",
    alt: "Figure 1",
    width,
    height: width / 2,
    sized: false,
    data: { type: "png" as const, bytes: PNG },
  });
  const extent = (xml: string) => {
    const [, cx, cy] = /<wp:extent cx="(\d+)" cy="(\d+)"/.exec(xml) ?? [];
    return [Number(cx) / 12700, Number(cy) / 12700];
  };

  it("stretch a picture alone in its paragraph to the text width by default, centered, with room to grow", async () => {
    const { xml, zip } = await bodyOf([{ kind: "paragraph", content: [image(300)] }]);
    expect(Object.keys(zip.files).some((name) => name.startsWith("word/media/"))).toBe(true);
    const [width, height] = extent(xml);
    expect(width).toBeCloseTo(451.3, 0);
    expect(height).toBeCloseTo(225.7, 0);
    expect(xml).toContain('<w:jc w:val="center"/>');
    expect(xml).toMatch(/w:lineRule="atLeast"/);
    expect(xml).toContain('descr="Figure 1"');
  });

  it("keep the rendered size when sizing is original", async () => {
    const { xml } = await bodyOf([{ kind: "paragraph", content: [image(300)] }], PLAIN, { imageSizing: "original" });
    expect(xml).toContain('<wp:extent cx="3810000" cy="1905000"/>');
  });

  it("keep a size the note set, even when sizing is full", async () => {
    const { xml } = await bodyOf([{ kind: "paragraph", content: [{ ...image(150), sized: true }] }]);
    expect(extent(xml)).toEqual([150, 75]);
  });

  it("leave pictures inside running text at their size", async () => {
    const { xml } = await bodyOf([{ kind: "paragraph", content: [{ kind: "text", text: "icon ", marks: {} }, image(12)] }]);
    expect(extent(xml)).toEqual([12, 6]);
  });

  it("shrink pictures wider than the text column", async () => {
    const { xml } = await bodyOf([{ kind: "paragraph", content: [image(900)] }], PLAIN, { imageSizing: "original" });
    expect(extent(xml)[0]).toBeCloseTo(451.3, 0);
  });

  it("shrink pictures taller than a page, keeping their proportions", async () => {
    const { xml } = await bodyOf([{ kind: "paragraph", content: [{ ...image(300), height: 3000 }] }]);
    const [width, height] = extent(xml);
    expect(height).toBeCloseTo(pictureHeightLimit(PLAIN), -1);
    expect(height).toBeLessThanOrEqual(pictureHeightLimit(PLAIN) + 0.5);
    expect(width! / height!).toBeCloseTo(0.1, 2);
  });

  it("skip pictures whose bytes could not be loaded", async () => {
    const { xml } = await bodyOf([{ kind: "paragraph", content: [{ ...image(100), data: undefined }] }]);
    expect(xml).not.toContain("<w:drawing>");
  });
});
