import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { faceCount, parseFont } from "../src/fonts/sfnt";
import { buildCollection, sampleFont } from "./helpers/font-builder";

describe("parseFont", () => {
  it("reads metrics, names and style", () => {
    const font = parseFont(sampleFont({ family: "Example Sans", subfamily: "Bold", weight: 700, fsSelection: 0x20 }));
    expect(font).toMatchObject({
      outlines: "truetype",
      unitsPerEm: 1000,
      numGlyphs: 6,
      bbox: [0, -200, 1000, 800],
      ascender: 800,
      descender: -200,
      lineGap: 90,
      capHeight: 700,
      xHeight: 480,
      weight: 700,
      bold: true,
      italic: false,
      underlinePosition: -100,
      underlineThickness: 50,
      fixedPitch: false,
    });
    expect(font.names).toEqual({ family: "Example Sans", subfamily: "Bold", postscriptName: "TestSans-Regular" });
  });

  it("falls back to a strikethrough at about half the x-height when the font gives none", () => {
    const font = parseFont(sampleFont());
    expect([font.strikeoutPosition, font.strikeoutSize]).toEqual([260, 50]);
  });

  it("uses the OS/2 typographic metrics when the font asks for them", () => {
    const font = parseFont(sampleFont({ fsSelection: 0x80 }));
    expect([font.ascender, font.descender, font.lineGap]).toEqual([750, -250, 100]);
  });

  it("reads italic from the style bits and the embedding permissions", () => {
    const font = parseFont(sampleFont({ fsSelection: 0x01, fsType: 0x0002 }));
    expect(font.italic).toBe(true);
    expect(font.fsType).toBe(2);
  });

  it.each([4, 12] as const)("maps characters to glyphs through a format %i character map", (format) => {
    const font = parseFont(sampleFont({ cmapFormat: format }));
    expect([" ", "A", "B", "Ä", "Z"].map((char) => font.glyphFor(char.codePointAt(0)!))).toEqual([1, 2, 3, 4, 0]);
  });

  it("reads advances and side bearings, including glyphs that share the last advance", () => {
    const font = parseFont(sampleFont({ numberOfHMetrics: 4 }));
    expect([0, 1, 2, 3, 4, 5].map((glyph) => font.advance(glyph))).toEqual([500, 250, 600, 620, 620, 620]);
    expect(font.leftSideBearing(2)).toBe(20);
    expect(font.leftSideBearing(5)).toBe(60);
  });

  it("reads each face of a collection", () => {
    const bytes = buildCollection([
      { glyphs: [{ advance: 500 }], cmap: new Map(), family: "First" },
      { glyphs: [{ advance: 700 }, { advance: 300 }], cmap: new Map([[0x41, 1]]), family: "Second" },
    ]);
    expect(faceCount(bytes)).toBe(2);
    expect(parseFont(bytes, 0).names.family).toBe("First");
    const second = parseFont(bytes, 1);
    expect(second.names.family).toBe("Second");
    expect(second.advance(second.glyphFor(0x41))).toBe(300);
    expect(() => parseFont(bytes, 2)).toThrow(/2 faces/);
  });

  it("rejects files that aren't fonts", () => {
    expect(() => parseFont(new TextEncoder().encode("definitely not a font file"))).toThrow();
  });
});

// Checks against real fonts, on machines that have them.
const ARIAL = "/System/Library/Fonts/Supplemental/Arial.ttf";
const MENLO = "/System/Library/Fonts/Menlo.ttc";

describe.skipIf(!existsSync(ARIAL))("parseFont with Arial", () => {
  // Read inside the test: a skipped describe still runs its body while collecting tests.
  it("reads the family, metrics and Cyrillic glyphs", () => {
    const font = parseFont(new Uint8Array(readFileSync(ARIAL)));
    expect(font.names.family).toBe("Arial");
    expect(font.strikeoutPosition).toBeGreaterThan(400);
    expect(font.unitsPerEm).toBe(2048);
    expect(font.glyphFor("Ж".codePointAt(0)!)).toBeGreaterThan(0);
    // Arial's digits are tabular: every digit has the same advance.
    const digits = [..."0123456789"].map((char) => font.advance(font.glyphFor(char.codePointAt(0)!)));
    expect(new Set(digits).size).toBe(1);
  });
});

describe.skipIf(!existsSync(MENLO))("parseFont with the Menlo collection", () => {
  it("finds the bold italic face by its style", () => {
    const bytes = new Uint8Array(readFileSync(MENLO));
    const faces = Array.from({ length: faceCount(bytes) }, (_, index) => parseFont(bytes, index));
    const boldItalic = faces.find((face) => face.bold && face.italic);
    expect(boldItalic?.names.family).toBe("Menlo");
    expect(boldItalic?.fixedPitch).toBe(true);
  });
});
