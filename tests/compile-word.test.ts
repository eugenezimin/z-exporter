import { describe, expect, it } from "vitest";
import {
  atLeastLine,
  border,
  bulletLevels,
  cellMargins,
  compilePage,
  compileStyles,
  exactLine,
  halfPoints,
  orderedLevels,
  ruleParagraph,
  spacerParagraph,
  textWidthPoints,
  twips,
} from "../src/compile/word";
import { PLAIN } from "../src/presets/builtin";

describe("unit conversion", () => {
  it("converts points to twips and half-points", () => {
    expect(twips(8)).toBe(160);
    expect(halfPoints(10.5)).toBe(21);
  });

  it("uses exact line spacing of size times line height", () => {
    expect(exactLine(11, 1.5)).toEqual({ line: 330, lineRule: "exact" });
  });
});

describe("compileStyles", () => {
  const styles = compileStyles(PLAIN);

  it("sets the body font, size, color and spacing as document defaults", () => {
    expect(styles.default?.document?.run).toMatchObject({ font: "Arial", size: 22, color: "1F2328" });
    expect(styles.default?.document?.paragraph?.spacing).toEqual({ before: 0, after: 160, line: 330, lineRule: "exact" });
  });

  it("compiles headings with their own line height and keep-with-next", () => {
    expect(styles.default?.heading1?.run).toMatchObject({ size: 44, bold: true, color: "111418" });
    expect(styles.default?.heading1?.paragraph).toMatchObject({
      spacing: { before: 400, after: 200, line: 550, lineRule: "exact" },
      keepNext: true,
    });
    expect(styles.default?.heading6?.run).toMatchObject({ italics: true, color: "656D76" });
  });

  it("defines the inline code character style with mono font and shading", () => {
    const code = styles.characterStyles?.find((s) => s.id === "InlineCode");
    expect(code?.run).toMatchObject({ font: "Courier New", size: 20, shading: { fill: "EFF1F3" } });
  });
});

describe("list numbering", () => {
  it("cycles bullet glyphs and indents each level", () => {
    const levels = bulletLevels(PLAIN);
    expect(levels).toHaveLength(9);
    expect(levels.map((l) => l.text).slice(0, 4)).toEqual(["•", "◦", "▪", "•"]);
    expect(levels[1]?.style?.paragraph?.indent).toEqual({ left: 640, hanging: 280 });
  });

  it("starts the outer ordered level at the list's first number", () => {
    const levels = orderedLevels(PLAIN, 3);
    expect(levels[0]).toMatchObject({ start: 3, text: "%1." });
    expect(levels[1]).toMatchObject({ start: 1, text: "%2." });
  });
});

describe("page geometry", () => {
  it("uses A4 with the preset margins", () => {
    expect(compilePage(PLAIN).page).toEqual({
      size: { width: 11906, height: 16838 },
      margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
    });
  });

  it("reports the text width in points", () => {
    expect(textWidthPoints(PLAIN)).toBeCloseTo(451.3, 1);
  });
});

describe("block styles", () => {
  const styles = compileStyles(PLAIN);
  const style = (id: string) => styles.paragraphStyles?.find((s) => s.id === id);

  it("sets code lines in the mono font with exact spacing and no paragraph gaps", () => {
    expect(style("CodeBlock")?.run).toMatchObject({ font: "Courier New", size: 19 });
    expect(style("CodeBlock")?.paragraph?.spacing).toEqual({ before: 0, after: 0, line: 276, lineRule: "exact" });
  });

  it("sets table text at the table size", () => {
    expect(style("TableText")?.run).toMatchObject({ size: 20 });
    expect(style("TableText")?.paragraph?.spacing).toEqual({ before: 0, after: 0, line: 270, lineRule: "exact" });
  });
});

describe("block helpers", () => {
  it("converts border widths to eighths of a point", () => {
    expect(border(PLAIN, "border", 0.75)).toEqual({ style: "single", size: 6, color: "D0D7DE" });
  });

  it("converts cell padding to twips", () => {
    expect(cellMargins([4, 6])).toEqual({ top: 80, bottom: 80, left: 120, right: 120 });
  });

  it("draws rules as a bottom border with the preset spacing", () => {
    expect(ruleParagraph(PLAIN)).toMatchObject({
      border: { bottom: { size: 8, color: "D0D7DE" } },
      spacing: { before: 240, after: 240 },
    });
  });

  it("makes spacers exactly as tall as the gap they replace", () => {
    expect(spacerParagraph(10).spacing).toEqual({ before: 0, after: 0, line: 200, lineRule: "exact" });
  });

  it("lets lines with pictures grow", () => {
    expect(atLeastLine(11, 1.5)).toEqual({ line: 330, lineRule: "atLeast" });
  });
});
