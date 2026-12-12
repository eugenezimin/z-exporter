import { describe, expect, it } from "vitest";
import { halfLeading, layoutParagraph } from "../src/typeset/paragraph";
import type { FaceChoice, FontSource, Line, ParagraphOptions, RunStyle, StyledInline, TextFragment, TypesetFont } from "../src/typeset/types";

/** Every character the font has is half an em wide, so at 10 pt each is 5 pt. */
const mono: TypesetFont = {
  glyphFor: (code) => (code === 0x2192 ? 0 : code),
  advance: (glyph) => (glyph === 0 ? 600 : 500),
  unitsPerEm: 1000,
  ascender: 800,
  descender: -200,
  underlinePosition: -100,
  underlineThickness: 50,
  strikeoutPosition: 300,
  strikeoutSize: 50,
};
/** A fallback that only has the arrow, a full em wide. */
const arrows: TypesetFont = { ...mono, glyphFor: (code) => (code === 0x2192 ? 1 : 0), advance: () => 1000 };

const regular: FaceChoice = { font: mono, syntheticBold: false, syntheticItalic: false };
const fallback: FaceChoice = { font: arrows, syntheticBold: false, syntheticItalic: false };
const fonts: FontSource = { face: () => regular, fallbacks: [fallback] };
const strut = { ascent: 8, descent: 2 };
const style: RunStyle = { family: "Mono", bold: false, italic: false, size: 10, color: "000000" };
const text = (value: string, extra: Partial<RunStyle> = {}): StyledInline => ({ kind: "text", text: value, style: { ...style, ...extra } });

const layout = (inlines: StyledInline[], options: Partial<ParagraphOptions> = {}): Line[] =>
  layoutParagraph(inlines, { width: 100, lineHeight: 15, align: "left", ...options }, fonts, strut);
const texts = (lines: Line[]) => lines.map((line) => line.fragments.map((fragment) => (fragment as TextFragment).text).join("|"));

describe("layoutParagraph", () => {
  it("keeps text that fits on one line in one fragment", () => {
    const [line] = layout([text("one two")]);
    expect(line).toMatchObject({ width: 35, height: 15, fragments: [{ kind: "text", x: 0, width: 35, text: "one two" }] });
  });

  it("fills lines greedily and leaves trailing spaces out of the width", () => {
    const lines = layout([text("aaaa bbbb cccc")], { width: 45 });
    expect(texts(lines)).toEqual(["aaaa bbbb", "cccc"]);
    expect(lines.map((line) => line.width)).toEqual([45, 20]);
  });

  it("breaks a word wider than the line between characters", () => {
    expect(texts(layout([text("abcdefghij")], { width: 20 }))).toEqual(["abcd", "efgh", "ij"]);
  });

  it("justifies by widening only the spaces, except on the last line", () => {
    const lines = layout([text("aa bb cc dd")], { width: 35, align: "justify" });
    expect(lines[0]!.fragments).toMatchObject([
      { x: 0, text: "aa " },
      { x: 25, text: "bb" },
    ]);
    expect(lines[1]!.fragments).toMatchObject([{ x: 0, text: "cc dd" }]);
  });

  it("does not justify a line that ends with a manual break", () => {
    const lines = layout([text("aa bb"), { kind: "break" }, text("cc")], { width: 100, align: "justify" });
    expect(lines[0]!.fragments).toMatchObject([{ x: 0, text: "aa bb" }]);
    expect(lines).toHaveLength(2);
  });

  it("gives an empty line after a trailing manual break", () => {
    expect(layout([text("aa"), { kind: "break" }])).toHaveLength(2);
  });

  it("centers and right-aligns by the width without trailing spaces", () => {
    expect(layout([text("abc ")], { align: "center" })[0]!.fragments[0]!.x).toBe(42.5);
    expect(layout([text("abc")], { align: "right" })[0]!.fragments[0]!.x).toBe(85);
  });

  it("takes characters the font lacks from the fallback font", () => {
    const [line] = layout([text("a→b")]);
    expect(line!.fragments).toMatchObject([
      { text: "a", x: 0, width: 5, face: regular },
      { text: "→", x: 5, width: 10, face: fallback },
      { text: "b", x: 15, width: 5, face: regular },
    ]);
  });

  it("hides soft hyphens inside a line and shows a hyphen where a line breaks at one", () => {
    expect(texts(layout([text("ex­ample")]))).toEqual(["example"]);
    expect(texts(layout([text("ex­ample")], { width: 25 }))).toEqual(["ex-", "ample"]);
  });

  it("finds break opportunities across differently styled runs", () => {
    // "well-known" is 50 pt, so the line breaks after the hyphen even though "known" is a new run.
    expect(texts(layout([text("well-"), text("known word", { bold: true })], { width: 40 }))).toEqual(["well-", "known", "word"]);
  });

  it("merges decorations across fragments and over justified spaces", () => {
    const lines = layout([text("aa bb cc dd", { underline: true, href: "https://example.com" })], { width: 35, align: "justify" });
    const underline = lines[0]!.decorations.find((decoration) => decoration.kind === "underline");
    const link = lines[0]!.decorations.find((decoration) => decoration.kind === "link");
    expect(underline).toMatchObject({ x: 0, width: 35, y: -1, thickness: 0.5 });
    expect(link).toMatchObject({ x: 0, width: 35, href: "https://example.com" });
  });

  it("gives backgrounds the font's ascent and descent and strikethroughs the font's position", () => {
    const [line] = layout([text("ab", { background: "fff3a3", strike: true })]);
    expect(line!.decorations).toEqual([
      { kind: "background", x: 0, width: 10, color: "fff3a3", ascent: 8, descent: 2 },
      { kind: "strike", x: 0, width: 10, color: "000000", y: 3, thickness: 0.5 },
    ]);
  });

  it("places the baseline inside an exact line by the baseline rule", () => {
    expect(layout([text("a")])[0]!.baseline).toBe(halfLeading(15, 8, 2));
    expect(layout([text("a")], { baseline: () => 12 })[0]!.baseline).toBe(12);
  });

  it("grows a line to fit a tall picture, which sits on the baseline", () => {
    const [line] = layout([{ kind: "image", width: 50, height: 40, image: "pic" }]);
    expect(line).toMatchObject({ height: 42, baseline: 40, fragments: [{ kind: "image", x: 0, width: 50, height: 40 }] });
  });

  it("wraps pictures like words", () => {
    const lines = layout([text("aa "), { kind: "image", width: 90, height: 10, image: "pic" }]);
    expect(lines).toHaveLength(2);
    expect(lines[1]!.fragments[0]).toMatchObject({ kind: "image", x: 0 });
  });

  it("gives an empty paragraph one line of the strut's height", () => {
    expect(layout([])).toEqual([{ height: 15, baseline: halfLeading(15, 8, 2), width: 0, fragments: [], decorations: [] }]);
  });
});
