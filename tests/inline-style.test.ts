import { describe, expect, it } from "vitest";
import { compileStyles } from "../src/compile/word";
import type { Image } from "../src/model/types";
import { BUILTIN_PRESETS, PLAIN } from "../src/presets/builtin";
import { runStyle, styleInlines, type BaseStyle } from "../src/typeset/inline-style";

const base: BaseStyle = { family: "Arial", bold: false, italic: false, size: 11, color: "1F2328" };

describe("runStyle", () => {
  it("keeps the paragraph style for plain text and adds bold, italic and strikethrough", () => {
    expect(runStyle({}, base, PLAIN)).toEqual({ ...base });
    expect(runStyle({ bold: true, italic: true, strike: true }, base, PLAIN)).toEqual({ ...base, bold: true, italic: true, strike: true });
  });

  it("keeps a bold heading bold", () => {
    expect(runStyle({}, { ...base, bold: true }, PLAIN).bold).toBe(true);
  });

  it("styles external links with the link color, underline and target", () => {
    expect(runStyle({ href: "https://e.com" }, base, PLAIN)).toMatchObject({ color: "2563C9", underline: true, href: "https://e.com" });
  });

  it("styles internal links like links but without a target", () => {
    const style = runStyle({ internalLink: true }, base, PLAIN);
    expect(style).toMatchObject({ color: "2563C9", underline: true });
    expect(style.href).toBeUndefined();
  });

  it("styles a link to a heading in the note with its target", () => {
    const style = runStyle({ internalLink: true, href: "#Heading" }, base, PLAIN);
    expect(style).toMatchObject({ color: "2563C9", underline: true, href: "#Heading" });
  });

  it("lets a highlight cover an inline code background", () => {
    expect(runStyle({ code: true, highlight: true }, base, PLAIN).background).toBe("FFF3A3");
  });
});

describe.each(BUILTIN_PRESETS.map((preset) => [preset.name, preset] as const))("%s matches the Word styles", (_, preset) => {
  const styles = compileStyles(preset);

  it("for inline code", () => {
    const word = styles.characterStyles!.find((style) => style.id === "InlineCode")!.run!;
    const style = runStyle({ code: true }, base, preset);
    expect(style.family).toBe(word.font);
    expect(style.size * 2).toBe(word.size);
    expect(style.color).toBe(word.color);
    expect(style.background).toBe(word.shading!.fill);
  });

  it("for links", () => {
    const word = styles.default!.hyperlink!.run!;
    const style = runStyle({ href: "x" }, base, preset);
    expect(style.color).toBe(word.color);
    expect(style.underline ?? false).toBe(word.underline !== undefined);
  });
});

describe("styleInlines", () => {
  const image: Image = { kind: "image", src: "a.png", alt: "", width: 100, height: 50, sized: false };

  it("styles text, keeps breaks and sizes pictures, telling the sizer whether a picture stands alone", () => {
    const calls: boolean[] = [];
    const sizer = (_: Image, alone: boolean) => {
      calls.push(alone);
      return { width: 200, height: 100 };
    };
    expect(styleInlines([image], base, PLAIN, sizer)).toEqual([{ kind: "image", width: 200, height: 100, image }]);
    styleInlines([{ kind: "text", text: "x", marks: {} }, image], base, PLAIN, sizer);
    expect(calls).toEqual([true, false]);
  });

  it("leaves out pictures the sizer can't place", () => {
    expect(styleInlines([image, { kind: "break" }], base, PLAIN, () => undefined)).toEqual([{ kind: "break" }]);
  });
});
