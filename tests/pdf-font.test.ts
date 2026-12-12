import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { parseFont } from "../src/fonts/sfnt";
import { cidToGidMap, PdfFont, subsetTag, toUnicodeMap, widths } from "../src/pdf/font";
import { name, PdfDocument } from "../src/pdf/objects";
import { sampleFont } from "./helpers/font-builder";

/** The decompressed bodies of every stream in a PDF, in order. */
function streams(pdf: Uint8Array): Buffer[] {
  const file = Buffer.from(pdf);
  const found: Buffer[] = [];
  for (const match of file.toString("latin1").matchAll(/\/Length (\d+)[^>]*>>\nstream\n/g)) {
    const start = match.index! + match[0].length;
    found.push(inflateSync(file.subarray(start, start + Number(match[1]))));
  }
  return found;
}

describe("PdfFont", () => {
  const font = parseFont(sampleFont({ postscriptName: "ExampleSans-Regular" }));

  function embedded(text: string) {
    const pdfFont = new PdfFont(font);
    const hex = pdfFont.encode(text);
    const doc = new PdfDocument();
    const ref = pdfFont.embed(doc);
    const bytes = doc.toBytes(doc.add({ Type: name("Catalog"), Font: ref }));
    return { hex, file: Buffer.from(bytes).toString("latin1"), streams: streams(bytes) };
  }

  it("encodes text as two-byte glyph ids", () => {
    expect(embedded("AB A").hex).toBe("<0002000300010002>");
  });

  it("writes a Type 0 font over a subset TrueType font with widths in thousandths of an em", () => {
    const { file } = embedded("AB");
    expect(file).toMatch(/\/Subtype \/Type0 \/BaseFont \/[A-Z]{6}\+ExampleSans-Regular \/Encoding \/Identity-H/);
    expect(file).toContain("/Subtype /CIDFontType2");
    expect(file).toContain("/W [2 [600 620]]");
    expect(file).toContain("/DW 500");
  });

  it("embeds a valid subset and maps each glyph id to its place in it", () => {
    const { streams: [fontFile, map] } = embedded("AB");
    const subset = parseFont(new Uint8Array(fontFile!));
    expect(subset.numGlyphs).toBe(3);
    expect([...map!]).toEqual([0, 0, 0, 0, 0, 1, 0, 2]);
  });

  it("maps glyphs back to their characters for copying and searching", () => {
    const toUnicode = embedded("AB").streams.at(-1)!.toString();
    expect(toUnicode).toContain("<0002> <0041>");
    expect(toUnicode).toContain("<0003> <0042>");
  });

  it("refuses fonts whose license forbids embedding", () => {
    expect(() => new PdfFont(parseFont(sampleFont({ fsType: 0x0002 })))).toThrow(/does not allow embedding/);
  });

  it("embeds the whole font when its license forbids subsetting", () => {
    const pdfFont = new PdfFont(parseFont(sampleFont({ fsType: 0x0100 })));
    pdfFont.encode("A");
    const doc = new PdfDocument();
    const file = Buffer.from(doc.toBytes(doc.add({ Font: pdfFont.embed(doc) }))).toString("latin1");
    expect(file).toContain("/CIDToGIDMap /Identity");
    expect(file).not.toMatch(/\/[A-Z]{6}\+/);
  });
});

describe("font helpers", () => {
  it("groups widths into runs of consecutive ids", () => {
    expect(widths([3, 4, 5, 9, 11, 12], (glyph) => glyph * 10)).toEqual([3, [30, 40, 50], 9, [90], 11, [110, 120]]);
  });

  it("writes the id-to-glyph map with two bytes per id", () => {
    expect([...cidToGidMap(new Map([[0, 0], [2, 1], [258, 2]]))].slice(0, 6)).toEqual([0, 0, 0, 0, 0, 1]);
    expect(cidToGidMap(new Map([[258, 2]])).length).toBe(518);
  });

  it("names a subset with six capital letters that depend on its glyphs", () => {
    expect(subsetTag([1, 2, 3])).toMatch(/^[A-Z]{6}$/);
    expect(subsetTag([1, 2, 3])).not.toBe(subsetTag([1, 2, 4]));
  });

  it("splits long ToUnicode maps into blocks of at most 100 entries", () => {
    const used = new Map(Array.from({ length: 250 }, (_, index) => [index + 1, String.fromCharCode(0x41 + (index % 26))]));
    const blocks = [...toUnicodeMap(used).matchAll(/(\d+) beginbfchar/g)].map((match) => Number(match[1]));
    expect(blocks).toEqual([100, 100, 50]);
  });

  it("writes characters beyond the Basic Multilingual Plane as surrogate pairs", () => {
    expect(toUnicodeMap(new Map([[7, "😀"]]))).toContain("<0007> <d83dde00>");
  });
});
