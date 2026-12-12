import { describe, expect, it } from "vitest";
import { fontMeasurer, textWidth } from "../src/fonts/metrics";
import { parseFont } from "../src/fonts/sfnt";
import { sampleFont } from "./helpers/font-builder";

const font = parseFont(sampleFont({ family: "Example Sans" }));

describe("textWidth", () => {
  it("adds the glyph advances and scales them to the point size", () => {
    // A (600) + B (620) + space (250) at 1000 units per em, set at 10 pt.
    expect(textWidth(font, "AB ", 10)).toBeCloseTo(14.7, 5);
  });

  it("uses the .notdef width for characters the font lacks", () => {
    expect(textWidth(font, "Z", 10)).toBeCloseTo(5, 5);
  });
});

describe("fontMeasurer", () => {
  it("measures known families with their font and hands others to the fallback", () => {
    const measure = fontMeasurer(new Map([["Example Sans", font]]), () => 99);
    expect(measure("A", "example sans", 10)).toBeCloseTo(6, 5);
    expect(measure("A", "Unknown", 10)).toBe(99);
  });
});
