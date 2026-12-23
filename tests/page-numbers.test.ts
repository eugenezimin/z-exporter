import { describe, expect, it } from "vitest";
import {
  pageNumberDistance,
  pageNumberLineHeight,
  pageNumberParts,
  pageNumberPlace,
  pageNumberText,
} from "../src/layout/page-numbers";
import { PLAIN } from "../src/presets/builtin";

describe("page number formats", () => {
  it("splits a format into text, the page and the number of pages", () => {
    expect(pageNumberParts("Page {page} of {total}")).toEqual([
      { kind: "text", text: "Page " },
      { kind: "page" },
      { kind: "text", text: " of " },
      { kind: "total" },
    ]);
    expect(pageNumberParts("{page}")).toEqual([{ kind: "page" }]);
  });

  it("reads the placeholders in any case and keeps other braces as text", () => {
    expect(pageNumberParts("{Page}/{TOTAL} {chapter}")).toEqual([
      { kind: "page" },
      { kind: "text", text: "/" },
      { kind: "total" },
      { kind: "text", text: " {chapter}" },
    ]);
  });

  it("writes the text of a page's number", () => {
    expect(pageNumberText("{page}", 3, 12)).toBe("3");
    expect(pageNumberText("– {page} –", 3, 12)).toBe("– 3 –");
    expect(pageNumberText("Page {page} of {total}", 3, 12)).toBe("Page 3 of 12");
    expect(pageNumberText("Draft", 3, 12)).toBe("Draft");
  });
});

describe("page number places", () => {
  it("names the margin and the alignment of each position", () => {
    expect(pageNumberPlace("none")).toBeUndefined();
    expect(pageNumberPlace("top-left")).toEqual({ edge: "top", align: "left" });
    expect(pageNumberPlace("bottom-center")).toEqual({ edge: "bottom", align: "center" });
    expect(pageNumberPlace("bottom-right")).toEqual({ edge: "bottom", align: "right" });
  });

  it("centers the number's line halfway between the paper's edge and the text", () => {
    const preset = { ...PLAIN, page: { ...PLAIN.page, margins: [60, 72, 90, 72] as [number, number, number, number] } };
    const line = pageNumberLineHeight(preset);
    expect(line).toBeCloseTo(PLAIN.pageNumbers.size * 1.2);
    expect(pageNumberDistance(preset, "top") + line / 2).toBeCloseTo(30);
    expect(pageNumberDistance(preset, "bottom") + line / 2).toBeCloseTo(45);
  });
});
