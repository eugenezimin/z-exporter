import { describe, expect, it } from "vitest";
import { PAPER_SIZE_IDS, PAPER_SIZES, pageTwips } from "../src/presets/page";

const MM = 1440 / 25.4;

describe("paper sizes", () => {
  it("match Word's sizes for the metric papers to within a twip", () => {
    const metric = { A3: [297, 420], A4: [210, 297], A5: [148, 210], B5: [176, 250] } as const;
    for (const [size, [width, height]] of Object.entries(metric)) {
      const paper = PAPER_SIZES[size as keyof typeof metric];
      expect(Math.abs(paper.width - width * MM)).toBeLessThan(1);
      expect(Math.abs(paper.height - height * MM)).toBeLessThan(1);
    }
  });

  it("use whole inches of 1440 twips for the American papers", () => {
    expect(PAPER_SIZES.Letter).toMatchObject({ width: 8.5 * 1440, height: 11 * 1440 });
    expect(PAPER_SIZES.Legal).toMatchObject({ width: 8.5 * 1440, height: 14 * 1440 });
    expect(PAPER_SIZES.Tabloid).toMatchObject({ width: 11 * 1440, height: 17 * 1440 });
    expect(PAPER_SIZES.Executive).toMatchObject({ width: 7.25 * 1440, height: 10.5 * 1440 });
  });

  it("are stored portrait", () => {
    for (const size of PAPER_SIZE_IDS) expect(PAPER_SIZES[size].width).toBeLessThan(PAPER_SIZES[size].height);
  });
});

describe("pageTwips", () => {
  it("keeps the paper portrait unless the page is landscape", () => {
    expect(pageTwips({ size: "A4", margins: [0, 0, 0, 0] })).toEqual({ width: 11906, height: 16838 });
    expect(pageTwips({ size: "A4", orientation: "portrait", margins: [0, 0, 0, 0] })).toEqual({ width: 11906, height: 16838 });
  });

  it("turns the paper for landscape", () => {
    expect(pageTwips({ size: "Letter", orientation: "landscape", margins: [0, 0, 0, 0] })).toEqual({ width: 15840, height: 12240 });
  });
});
