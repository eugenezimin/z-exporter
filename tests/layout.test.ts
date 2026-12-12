import { describe, expect, it } from "vitest";
import { pictureHeightLimit, pictureSize, picturesOnly } from "../src/layout/pictures";
import { columnWidths } from "../src/layout/tables";
import type { Table } from "../src/model/types";
import { PLAIN } from "../src/presets/builtin";

const image = (width: number, sized = false) => ({
  kind: "image" as const,
  src: "x",
  alt: "",
  width,
  height: width / 2,
  sized,
  data: { type: "png" as const, bytes: new Uint8Array() },
});

/** A box as wide as given and tall enough for every picture these tests place. */
const box = (width: number) => ({ width, height: 10_000 });
const tall = (height: number, sized = false) => ({ ...image(height / 2, sized), height });

describe("pictureSize", () => {
  it("fills the box when alone and unsized, rounded to whole pixels", () => {
    expect(pictureSize(image(300), box(451.3), true, "full")).toEqual({ width: 451.5, height: 225.75 });
  });

  it("keeps a size set in the note and the rendered size when sizing is original", () => {
    expect(pictureSize(image(150, true), box(451.3), true, "full")).toEqual({ width: 150, height: 75 });
    expect(pictureSize(image(150), box(451.3), true, "original")).toEqual({ width: 150, height: 75 });
  });

  it("shrinks wide pictures and skips pictures without data", () => {
    expect(pictureSize(image(900), box(450), false, "original")).toEqual({ width: 450, height: 225 });
    expect(pictureSize({ ...image(100), data: undefined }, box(450), true, "full")).toBeUndefined();
  });

  it("shrinks a picture taller than the page allows, keeping its proportions", () => {
    const limit = { width: 450, height: 600 };
    expect(pictureSize(tall(1600), limit, true, "full")).toEqual({ width: 300, height: 600 });
    expect(pictureSize(tall(1600), limit, true, "original")).toEqual({ width: 300, height: 600 });
    expect(pictureSize(tall(1600, true), limit, false, "full")).toEqual({ width: 300, height: 600 });
  });

  it("leaves pictures that fit the page alone", () => {
    expect(pictureSize(tall(540), { width: 450, height: 600 }, true, "original")).toEqual({ width: 270, height: 540 });
  });
});

describe("pictureHeightLimit", () => {
  const { body, table } = PLAIN;
  const textHeight = 841.9 - 72 - 72;
  const room = body.spaceBefore + body.spaceAfter + body.size * body.lineHeight;

  it("leaves room on an empty page for the paragraph spacing and the line the picture sits on", () => {
    expect(pictureHeightLimit(PLAIN)).toBeCloseTo(textHeight - room, 5);
  });

  it("follows the page when it is turned", () => {
    const landscape = { ...PLAIN, page: { ...PLAIN.page, orientation: "landscape" as const } };
    expect(pictureHeightLimit(landscape)).toBeCloseTo(595.3 - 144 - room, 5);
  });

  it("also leaves room in a table for the cell padding and a repeated header row", () => {
    const padding = 2 * table.cellPadding[0];
    expect(pictureHeightLimit(PLAIN, true)).toBeCloseTo(textHeight - room - padding - (padding + table.size * table.lineHeight), 5);
  });
});

describe("picturesOnly", () => {
  it("is true only for paragraphs of pictures and breaks", () => {
    expect(picturesOnly([image(1), { kind: "break" }])).toBe(true);
    expect(picturesOnly([image(1), { kind: "text" }])).toBe(false);
    expect(picturesOnly([])).toBe(false);
  });
});

describe("columnWidths", () => {
  const table = (widths: number[]): Table => ({
    kind: "table",
    align: [],
    columnWidths: widths,
    header: widths.map(() => ({ content: [] })),
    rows: [],
  });

  it("stretches rendered proportions to the full width", () => {
    expect(columnWidths(table([100, 300]), 400, PLAIN)).toEqual([100, 300].map((w) => w));
    expect(columnWidths(table([50, 150]), 400, PLAIN)).toEqual([100, 300]);
  });

  it("splits evenly when nothing was measured", () => {
    expect(columnWidths({ ...table([]), header: [{ content: [] }, { content: [] }] }, 400, PLAIN)).toEqual([200, 200]);
  });
});
