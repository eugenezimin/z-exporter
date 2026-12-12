import { describe, expect, it } from "vitest";
import { parseFont } from "../src/fonts/sfnt";
import type { Image } from "../src/model/types";
import { pageShapes } from "../src/preview/shapes";
import type { PageItem } from "../src/typeset/paginate";
import type { FaceChoice, Line } from "../src/typeset/types";
import { sampleFont } from "./helpers/font-builder";

const regular: FaceChoice = { font: parseFont(sampleFont({ family: "Test Sans" })), syntheticBold: false, syntheticItalic: false };
const bold: FaceChoice = { font: parseFont(sampleFont({ family: "Test Sans", weight: 700 })), syntheticBold: false, syntheticItalic: false };
const faked: FaceChoice = { ...regular, syntheticBold: true, syntheticItalic: true };
const picture = { kind: "image", src: "x.png", alt: "", width: 20, height: 10, sized: false } as Image;

const line: Line = {
  height: 20,
  baseline: 15,
  width: 60,
  fragments: [
    { kind: "text", x: 0, width: 12.2, text: "AB", face: regular, size: 10, color: "112233" },
    { kind: "text", x: 14, width: 6, text: "A", face: bold, size: 10, color: "112233" },
    { kind: "text", x: 20, width: 6, text: "A", face: faked, size: 10, color: "112233" },
    { kind: "image", x: 30, width: 20, height: 10, image: picture },
  ],
  decorations: [
    { kind: "background", x: 0, width: 12.2, color: "FFF3A3", ascent: 8, descent: 2 },
    { kind: "underline", x: 0, width: 12.2, color: "112233", y: -1, thickness: 0.5 },
    { kind: "link", x: 0, width: 12.2, href: "https://example.com" },
  ],
};

const items: PageItem[] = [
  { kind: "bookmark", level: 1, title: "Intro", x: 72, y: 72 },
  { kind: "line", x: 72, y: 100, line },
  { kind: "rect", x: 72, y: 200, width: 100, height: 50, color: "F6F8FA" },
  { kind: "stroke", x1: 72, y1: 300, x2: 172, y2: 300, width: 1, color: "D0D7DE" },
];

describe("pageShapes", () => {
  const shapes = pageShapes(items, (image) => (image === picture ? "blob:picture" : undefined));

  it("draws backgrounds under the text and underlines over it, then boxes and rules", () => {
    expect(shapes.map((shape) => shape.tag)).toEqual(["rect", "text", "text", "text", "image", "rect", "rect", "line"]);
  });

  it("puts text on the baseline in the font the layout measured, held to its measured width", () => {
    expect(shapes[1]).toEqual({
      tag: "text",
      text: "AB",
      attrs: {
        x: "72",
        y: "115",
        "font-size": "10",
        fill: "#112233",
        "font-family": '"Test Sans", sans-serif',
        "font-weight": "400",
        "font-style": "normal",
        textLength: "12.2",
        lengthAdjust: "spacing",
      },
    });
  });

  it("uses a real bold face's weight and asks the browser to fake missing styles", () => {
    expect(shapes[2]!.attrs).toMatchObject({ "font-weight": "700", "font-style": "normal" });
    expect(shapes[2]!.attrs.textLength).toBeUndefined();
    expect(shapes[3]!.attrs).toMatchObject({ "font-weight": "700", "font-style": "italic" });
  });

  it("places backgrounds, underlines and pictures around the baseline", () => {
    expect(shapes[0]!.attrs).toMatchObject({ x: "72", y: "107", width: "12.2", height: "10", fill: "#FFF3A3" });
    expect(shapes[5]!.attrs).toMatchObject({ x: "72", y: "115.75", height: "0.5" });
    expect(shapes[4]!.attrs).toMatchObject({ href: "blob:picture", x: "102", y: "105", width: "20", height: "10" });
  });

  it("draws boxes and rules where the layout put them", () => {
    expect(shapes[6]!.attrs).toEqual({ x: "72", y: "200", width: "100", height: "50", fill: "#F6F8FA" });
    expect(shapes[7]!.attrs).toEqual({ x1: "72", y1: "300", x2: "172", y2: "300", stroke: "#D0D7DE", "stroke-width": "1" });
  });

  it("keeps the spaces where runs of different styles meet", () => {
    const spaced: Line = { ...line, fragments: [{ kind: "text", x: 0, width: 30, text: " A B ", face: regular, size: 10, color: "112233" }], decorations: [] };
    expect(pageShapes([{ kind: "line", x: 0, y: 0, line: spaced }], () => undefined)[0]!.text).toBe("\u00a0A\u00a0B\u00a0");
  });

  it("leaves out pictures it has no source for", () => {
    expect(pageShapes(items, () => undefined).some((shape) => shape.tag === "image")).toBe(false);
  });
});
