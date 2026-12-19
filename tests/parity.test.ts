// The PDF and the .docx only look the same if both compilers turn every preset value into the
// same number, so this checks the CSS against the Word styles for every built-in preset.

import { describe, expect, it } from "vitest";
import { compileCss, compileScreenCss, printPage } from "../src/compile/css";
import { compileStyles, pageSizePoints, textWidthPoints } from "../src/compile/word";
import { BUILTIN_PRESETS } from "../src/presets/builtin";

function parseCss(css: string): Map<string, Record<string, string>> {
  const rules = new Map<string, Record<string, string>>();
  for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const declarations: Record<string, string> = {};
    for (const line of body!.split(";")) {
      const at = line.indexOf(":");
      if (at > 0) declarations[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    }
    rules.set(selector!.trim(), { ...rules.get(selector!.trim()), ...declarations });
  }
  return rules;
}

const points = (value: string | undefined) => Number(value?.replace(/pt$/, ""));
const fromTwips = (twips: number | undefined) => (twips ?? NaN) / 20;
const fromHalfPoints = (halfPoints: number | undefined) => (halfPoints ?? NaN) / 2;
const firstFont = (value: string | undefined) => /^"([^"]+)"/.exec(value ?? "")?.[1];
const paddingOf = (value: string | undefined) => (value ?? "").split(/\s+/).map(points);

describe.each(BUILTIN_PRESETS.map((preset) => [preset.name, preset] as const))("%s", (_, preset) => {
  const css = parseCss(compileCss(preset));
  const styles = compileStyles(preset);
  const rule = (selector: string) => css.get(selector) ?? {};

  it("matches body text", () => {
    const doc = styles.default!.document!;
    expect(firstFont(rule(".wx-doc")["font-family"])).toBe(doc.run!.font);
    expect(points(rule(".wx-doc")["font-size"])).toBe(fromHalfPoints(doc.run!.size as number));
    expect(rule(".wx-doc").color).toBe(`#${String(doc.run!.color).toLowerCase()}`);
    const p = rule(".wx-doc p");
    expect(points(p["line-height"])).toBeCloseTo(fromTwips(doc.paragraph!.spacing!.line), 1);
    const [before, , after] = paddingOf(p.padding);
    expect(before).toBe(fromTwips(doc.paragraph!.spacing!.before));
    expect(after).toBe(fromTwips(doc.paragraph!.spacing!.after));
    expect(p["text-align"]).toBe(doc.paragraph!.alignment === "both" ? "justify" : "left");
  });

  it("matches list item spacing", () => {
    expect(points(rule(".wx-doc p.wx-li")["padding-bottom"])).toBe(fromTwips(styles.default!.listParagraph!.paragraph!.spacing!.after));
  });

  it.each([1, 2, 3, 4, 5, 6] as const)("matches heading %i", (level) => {
    const word = styles.default![`heading${level}`]!;
    const h = rule(`.wx-doc h${level}`);
    expect(firstFont(h["font-family"])).toBe(word.run!.font);
    expect(points(h["font-size"])).toBe(fromHalfPoints(word.run!.size as number));
    expect(h["font-weight"]).toBe(word.run!.bold ? "700" : "400");
    expect(h["font-style"]).toBe(word.run!.italics ? "italic" : "normal");
    expect(h.color).toBe(`#${String(word.run!.color).toLowerCase()}`);
    expect(points(h["line-height"])).toBeCloseTo(fromTwips(word.paragraph!.spacing!.line), 1);
    const [before, , after] = paddingOf(h.padding);
    expect(before).toBe(fromTwips(word.paragraph!.spacing!.before));
    expect(after).toBe(fromTwips(word.paragraph!.spacing!.after));
  });

  it("matches inline code", () => {
    const word = styles.characterStyles!.find((s) => s.id === "InlineCode")!.run!;
    const code = rule(".wx-doc code.wx-code");
    expect(firstFont(code["font-family"])).toBe(word.font);
    expect(points(code["font-size"])).toBe(fromHalfPoints(word.size as number));
    expect(code.color).toBe(`#${String(word.color).toLowerCase()}`);
    expect(code.background).toBe(`#${String(word.shading!.fill).toLowerCase()}`);
  });

  it("matches code blocks", () => {
    const word = styles.paragraphStyles!.find((s) => s.id === "CodeBlock")!;
    const line = rule(".wx-doc .wx-codeline");
    expect(firstFont(line["font-family"])).toBe(word.run!.font);
    expect(points(line["font-size"])).toBe(fromHalfPoints(word.run!.size as number));
    expect(points(line["line-height"])).toBeCloseTo(fromTwips(word.paragraph!.spacing!.line), 1);
  });

  it.each(Object.keys(preset.codeBlock.syntax))("matches %s tokens in code blocks", (token) => {
    const word = styles.characterStyles!.find((s) => s.id === `Code${token.charAt(0).toUpperCase()}${token.slice(1)}`)!.run!;
    expect(rule(`.wx-doc .wx-codeline .wx-syntax-${token}`).color).toBe(`#${String(word.color).toLowerCase()}`);
  });

  it("matches table text and headers", () => {
    const text = styles.paragraphStyles!.find((s) => s.id === "TableText")!;
    const header = styles.paragraphStyles!.find((s) => s.id === "TableHeader")!;
    const cell = rule(".wx-doc .wx-table th, .wx-doc .wx-table td");
    const th = rule(".wx-doc .wx-table th");
    expect(points(cell["font-size"])).toBe(fromHalfPoints(text.run!.size as number));
    expect(points(cell["line-height"])).toBeCloseTo(fromTwips(text.paragraph!.spacing!.line), 1);
    expect(th["font-weight"]).toBe(header.run!.bold ? "700" : "400");
    expect(th.color).toBe(`#${String(header.run!.color).toLowerCase()}`);
  });
});

describe("print page", () => {
  it.each(BUILTIN_PRESETS.map((preset) => [preset.name, preset] as const))(
    "%s keeps the text column in place and puts the printable edges on whole pixels",
    (_, preset) => {
      const page = printPage(preset);
      const [top, right, bottom, left] = page.margins;
      const [presetTop, presetRight, presetBottom, presetLeft] = preset.page.margins;
      const css = parseCss(compileCss(preset));
      const doc = css.get(".wx-doc")!;
      // Two points of room on each side, with the text column moved back to the preset's margin.
      expect(left + points(doc["margin-left"])).toBeCloseTo(presetLeft, 5);
      expect(right).toBeCloseTo(presetRight - 2, 5);
      // Top and bottom edges sit on whole CSS pixels, within a pixel of the preset's margins.
      const px = (value: number) => value / 0.75;
      expect(Number.isInteger(Math.round(px(top) * 1e6) / 1e6)).toBe(true);
      expect(Number.isInteger(Math.round(px(page.height - bottom) * 1e6) / 1e6)).toBe(true);
      expect(Math.abs(top - presetTop)).toBeLessThanOrEqual(0.375);
      expect(bottom - presetBottom).toBeGreaterThanOrEqual(0);
      expect(bottom - presetBottom).toBeLessThan(1);
      expect(css.get("@page")?.margin).toBe(page.margins.map((m) => `${Number(m.toFixed(3))}pt`).join(" "));
    },
  );

  it("prints a landscape page wider than it is tall", () => {
    const preset = { ...BUILTIN_PRESETS[0]!, page: { ...BUILTIN_PRESETS[0]!.page, orientation: "landscape" as const } };
    expect(printPage(preset)).toMatchObject({ width: 841.9, height: 595.3 });
    expect(parseCss(compileCss(preset)).get("@page")?.size).toBe("841.9pt 595.3pt");
  });
});

describe("screen sheet", () => {
  it.each(BUILTIN_PRESETS.map((preset) => [preset.name, preset] as const))(
    "%s shows the text column at the Word file's width inside the preset's margins",
    (_, preset) => {
      const css = compileScreenCss(preset);
      expect(css.startsWith("@media screen {")).toBe(true);
      const doc = parseCss(css.slice("@media screen {".length, -1)).get(".wx-doc")!;
      const [top, right, bottom, left] = paddingOf(doc.padding);
      expect([top, right, bottom, left]).toEqual(preset.page.margins.map((m) => Number(m.toFixed(3))));
      expect(points(doc.width)).toBeCloseTo(pageSizePoints(preset).width, 3);
      expect(points(doc.width) - left! - right!).toBeCloseTo(textWidthPoints(preset), 2);
    },
  );
});

describe("unpaged CSS", () => {
  const preset = BUILTIN_PRESETS[0]!;
  const raw = compileCss(preset, { paged: false });
  const css = parseCss(raw);

  it("refers to no paper, margins or page breaks", () => {
    expect(raw).not.toContain("@page");
    expect(raw).not.toMatch(/break-|orphans|widows/);
    expect(css.get(".wx-doc")).not.toHaveProperty("width");
    expect(css.get(".wx-doc")).not.toHaveProperty("margin-left");
  });

  it("keeps the preset's type and colors", () => {
    const paged = parseCss(compileCss(preset));
    const withoutBreaks = (declarations: Record<string, string> = {}) =>
      Object.fromEntries(Object.entries(declarations).filter(([property]) => !/break/.test(property)));
    for (const selector of [".wx-doc p", ".wx-doc h1", ".wx-doc .wx-codeblock", ".wx-doc .wx-codeline", ".wx-doc .wx-table th"]) {
      expect(css.get(selector)).toEqual(withoutBreaks(paged.get(selector)));
    }
  });

  it("lets pictures shrink with the window", () => {
    expect(css.get(".wx-doc img")).toMatchObject({ "max-width": "100%", height: "auto" });
  });

  it("sizes content-width tables to their content and full-width tables to the window", () => {
    expect(css.get(".wx-doc table.wx-table")?.["table-layout"]).toBe("fixed");
    const content = { ...preset, table: { ...preset.table, width: "content" as const } };
    expect(parseCss(compileCss(content, { paged: false })).get(".wx-doc table.wx-table")?.["table-layout"]).toBe("auto");
    expect(parseCss(compileCss(content)).get(".wx-doc table.wx-table")?.["table-layout"]).toBe("fixed");
  });
});
