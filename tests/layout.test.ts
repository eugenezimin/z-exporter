import { describe, expect, it } from "vitest";
import { pictureSize, picturesOnly } from "../src/layout/pictures";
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

describe("pictureSize", () => {
  it("fills the box when alone and unsized, rounded to whole pixels", () => {
    expect(pictureSize(image(300), 451.3, true, "full")).toEqual({ width: 451.5, height: 225.75 });
  });

  it("keeps a size set in the note and the rendered size when sizing is original", () => {
    expect(pictureSize(image(150, true), 451.3, true, "full")).toEqual({ width: 150, height: 75 });
    expect(pictureSize(image(150), 451.3, true, "original")).toEqual({ width: 150, height: 75 });
  });

  it("shrinks wide pictures and skips pictures without data", () => {
    expect(pictureSize(image(900), 450, false, "original")).toEqual({ width: 450, height: 225 });
    expect(pictureSize({ ...image(100), data: undefined }, 450, true, "full")).toBeUndefined();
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
