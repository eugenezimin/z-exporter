import { describe, expect, it } from "vitest";
import {
  atLeastLine,
  border,
  cellMargins,
  compilePage,
  compileStyles,
  exactLine,
  halfPoints,
  listLevels,
  pageSizePoints,
  ruleParagraph,
  spacerParagraph,
  textWidthPoints,
  twips,
} from "../src/compile/word";
import { listGeometry, listMarkers, listTextStart } from "../src/layout/lists";
import { PLAIN } from "../src/presets/builtin";
import type { Preset } from "../src/presets/types";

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
    expect(styles.default?.document?.paragraph?.alignment).toBe("left");
  });

  it("justifies body text when the preset asks, keeping headings, tables and code left-aligned", () => {
    const justified = compileStyles({ ...PLAIN, body: { ...PLAIN.body, align: "justify" } });
    expect(justified.default?.document?.paragraph?.alignment).toBe("both");
    expect(justified.default?.heading2?.paragraph?.alignment).toBe("left");
    for (const id of ["CodeBlock", "TableText"]) {
      expect(justified.paragraphStyles?.find((s) => s.id === id)?.paragraph?.alignment).toBe("left");
    }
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

  it("defines a character style per syntax token in the preset's colors", () => {
    const syntax = styles.characterStyles?.filter((s) => s.id.startsWith("Code"));
    expect(syntax).toHaveLength(Object.keys(PLAIN.codeBlock.syntax).length);
    expect(syntax?.find((s) => s.id === "CodeKeyword")).toMatchObject({ name: "Code Keyword", run: { color: "CF222E" } });
    expect(syntax?.find((s) => s.id === "CodeComment")?.run).toEqual({ color: "5F6873" });
  });
});

describe("list numbering", () => {
  it("lists every number an ordered list shows, and one bullet for unordered lists", () => {
    expect(listMarkers(PLAIN, true, 8, 4, 0)).toEqual(["8.", "9.", "10.", "11."]);
    expect(listMarkers(PLAIN, false, 1, 4, 1)).toEqual(["◦"]);
  });

  it("keeps the preset hanging indent while markers fit", () => {
    expect(listGeometry(PLAIN, 6, undefined)).toEqual({ depth: 0, markerStart: 0, markerBox: 14 });
  });

  it("grows the marker box only by what wider numbers need", () => {
    // "10." at 11 pt is about 15.3 pt wide; with the 5 pt gap the box becomes 20.5 pt, not a tab stop.
    const two = listGeometry(PLAIN, 15.3, undefined);
    const three = listGeometry(PLAIN, 21.4, undefined);
    expect(two.markerBox).toBe(20.5);
    expect(three.markerBox).toBe(26.5);
  });

  it("moves nested lists with their parent's text", () => {
    const parent = listGeometry(PLAIN, 15.3, undefined);
    const child = listGeometry(PLAIN, 4, parent);
    expect(child).toEqual({ depth: 1, markerStart: 20.5 + 18 - 14, markerBox: 14 });
    expect(listTextStart(child)).toBe(38.5);
  });

  it("writes the geometry into the list's own level and steps the others by the indent", () => {
    const geometry = listGeometry(PLAIN, 15.3, undefined);
    const levels = listLevels(PLAIN, true, 3, geometry);
    expect(levels).toHaveLength(9);
    expect(levels[0]).toMatchObject({ start: 3, text: "%1.", style: { paragraph: { indent: { left: 410, hanging: 410 } } } });
    expect(levels[1]).toMatchObject({ start: 1, text: "%2.", style: { paragraph: { indent: { left: 770, hanging: 410 } } } });
  });

  it("cycles bullet glyphs by level", () => {
    const levels = listLevels(PLAIN, false, 1, listGeometry(PLAIN, 4, undefined));
    expect(levels.map((l) => l.text).slice(0, 4)).toEqual(["•", "◦", "▪", "•"]);
  });
});

describe("page geometry", () => {
  const landscape: Preset = { ...PLAIN, page: { size: "Letter", orientation: "landscape", margins: [72, 54, 72, 54] } };

  it("uses A4 with the preset margins", () => {
    expect(compilePage(PLAIN).page).toEqual({
      size: { width: 11906, height: 16838, orientation: "portrait" },
      margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
    });
  });

  it("gives Word the portrait paper and lets it turn the page for landscape", () => {
    expect(compilePage(landscape).page?.size).toEqual({ width: 12240, height: 15840, orientation: "landscape" });
  });

  it("measures the page and the text width the way the page is turned", () => {
    expect(pageSizePoints(landscape)).toEqual({ width: 792, height: 612 });
    expect(textWidthPoints(landscape)).toBe(792 - 108);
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

  it("bases the header style on table text with the preset color and weight", () => {
    expect(style("TableHeader")).toMatchObject({ basedOn: "TableText", run: { bold: true, color: "1F2328" } });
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
