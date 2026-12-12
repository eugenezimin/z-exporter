import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseFont, type SfntFont } from "../src/fonts/sfnt";
import { subsetFont } from "../src/fonts/subset";
import { sampleFont } from "./helpers/font-builder";

/** Component glyph ids of a composite glyph, read straight from the glyf and loca tables. */
function componentsOf(font: SfntFont, glyph: number): number[] {
  const view = new DataView(font.bytes.buffer, font.bytes.byteOffset, font.bytes.byteLength);
  const loca = font.tables.get("loca")!.offset;
  const start = font.tables.get("glyf")!.offset + view.getUint32(loca + glyph * 4);
  if (view.getInt16(start) >= 0) return [];
  const found: number[] = [];
  let at = start + 10;
  for (;;) {
    const flags = view.getUint16(at);
    found.push(view.getUint16(at + 2));
    at += 4 + (flags & 1 ? 4 : 2);
    if (!(flags & 0x20)) return found;
  }
}

function wholeChecksum(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let sum = 0;
  for (let at = 0; at + 4 <= bytes.length; at += 4) sum = (sum + view.getUint32(at)) >>> 0;
  return sum;
}

describe("subsetFont", () => {
  const original = parseFont(sampleFont());

  it("keeps .notdef, the requested glyphs and the components of composites, renumbered in order", () => {
    const { glyphMap } = subsetFont(original, [4]);
    expect([...glyphMap]).toEqual([[0, 0], [2, 1], [4, 2], [5, 3]]);
  });

  it("produces a valid font with the original widths and renumbered components", () => {
    const { bytes, glyphMap } = subsetFont(original, [4, 3]);
    const subset = parseFont(bytes);
    expect(subset.numGlyphs).toBe(5);
    for (const [from, to] of glyphMap) expect(subset.advance(to)).toBe(original.advance(from));
    expect(componentsOf(subset, glyphMap.get(4)!)).toEqual([glyphMap.get(2), glyphMap.get(5)]);
    expect(subset.unitsPerEm).toBe(original.unitsPerEm);
  });

  it("sets the checksum adjustment so the whole font sums to the TrueType constant", () => {
    expect(wholeChecksum(subsetFont(original, [2]).bytes)).toBe(0xb1b0afba);
  });

  it("keeps only .notdef when nothing is requested, and ignores glyph ids the font lacks", () => {
    expect([...subsetFont(original, [99]).glyphMap]).toEqual([[0, 0]]);
  });

  it("leaves the original bytes untouched, even when they come from a Node Buffer", () => {
    const buffer = Buffer.from(sampleFont());
    const before = Buffer.from(buffer);
    subsetFont(parseFont(buffer), [4]);
    expect(buffer.equals(before)).toBe(true);
  });

  it("refuses fonts with PostScript outlines", () => {
    expect(() => subsetFont({ ...original, outlines: "cff" }, [2])).toThrow(/TrueType outlines/);
  });
});

const ARIAL = "/System/Library/Fonts/Supplemental/Arial.ttf";

describe.skipIf(!existsSync(ARIAL))("subsetFont with Arial", () => {
  it("cuts the font to a few kilobytes and keeps every kept glyph's width", () => {
    const bytes = new Uint8Array(readFileSync(ARIAL));
    const font = parseFont(bytes);
    const glyphs = [..."Привет, PDF!"].map((char) => font.glyphFor(char.codePointAt(0)!));
    const { bytes: subsetBytes, glyphMap } = subsetFont(font, glyphs);
    const subset = parseFont(subsetBytes);
    expect(subsetBytes.length).toBeLessThan(bytes.length / 50);
    for (const [from, to] of glyphMap) expect(subset.advance(to)).toBe(font.advance(from));
  });
});
