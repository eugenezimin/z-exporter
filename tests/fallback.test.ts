import { describe, expect, it } from "vitest";
import { splitByCoverage, type GlyphSource } from "../src/fonts/fallback";

/** A font that has exactly the given characters. */
const covering = (chars: string): GlyphSource => {
  const codes = new Set([...chars].map((char) => char.codePointAt(0)!));
  return { glyphFor: (code) => (codes.has(code) ? 1 : 0) };
};

describe("splitByCoverage", () => {
  const latin = covering("abc ");
  const symbols = covering("→✓́");

  it("keeps text the chosen font covers in one run", () => {
    expect(splitByCoverage("abc cab", [latin, symbols])).toEqual([{ font: 0, text: "abc cab" }]);
  });

  it("takes characters the chosen font lacks from the first fallback that has them", () => {
    expect(splitByCoverage("a → b ✓", [latin, symbols])).toEqual([
      { font: 0, text: "a " },
      { font: 1, text: "→" },
      { font: 0, text: " b " },
      { font: 1, text: "✓" },
    ]);
  });

  it("keeps a combining mark with the character it modifies when that font has it", () => {
    const withMark = covering("é");
    expect(splitByCoverage("é", [withMark, symbols])).toEqual([{ font: 0, text: "é" }]);
    expect(splitByCoverage("á", [latin, symbols])).toEqual([
      { font: 0, text: "a" },
      { font: 1, text: "́" },
    ]);
  });

  it("leaves characters no font has with the chosen font", () => {
    expect(splitByCoverage("a😀", [latin, symbols])).toEqual([{ font: 0, text: "a😀" }]);
  });
});
