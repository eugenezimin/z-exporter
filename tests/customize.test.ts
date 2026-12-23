import { describe, expect, it } from "vitest";
import { PLAIN } from "../src/presets/builtin";
import { customizePreset } from "../src/presets/customize";

describe("customizePreset", () => {
  it("replaces only the fonts that were chosen", () => {
    const preset = customizePreset(PLAIN, { fonts: { body: "Georgia", heading: "  ", mono: undefined } });
    expect(preset.fonts).toEqual({ body: "Georgia", heading: "Arial", mono: "Courier New" });
  });

  it("justifies body text on request and otherwise keeps the preset alignment", () => {
    expect(customizePreset(PLAIN, { justify: true }).body.align).toBe("justify");
    expect(customizePreset(PLAIN, {}).body.align).toBe("left");
  });

  it("puts the page on other paper and turns it on request, keeping the preset margins", () => {
    expect(customizePreset(PLAIN, { paperSize: "Letter", orientation: "landscape" }).page).toEqual({
      size: "Letter",
      orientation: "landscape",
      margins: PLAIN.page.margins,
    });
    expect(customizePreset(PLAIN, {}).page).toMatchObject({ size: "A4", orientation: undefined });
    expect(customizePreset(PLAIN, { paperSize: "" }).page.size).toBe("A4");
  });

  it("places page numbers on request, with the number alone when the format is empty", () => {
    expect(customizePreset(PLAIN, {}).pageNumbers).toEqual(PLAIN.pageNumbers);
    expect(customizePreset(PLAIN, { pageNumberPosition: "top-right", pageNumberFormat: "Page {page} of {total}" }).pageNumbers).toEqual({
      ...PLAIN.pageNumbers,
      position: "top-right",
      format: "Page {page} of {total}",
    });
    expect(customizePreset(PLAIN, { pageNumberFormat: "   " }).pageNumbers.format).toBe("{page}");
  });

  it("leaves the original preset untouched", () => {
    customizePreset(PLAIN, {
      fonts: { body: "Georgia" },
      justify: true,
      paperSize: "A3",
      orientation: "landscape",
      pageNumberPosition: "bottom-center",
      pageNumberFormat: "– {page} –",
    });
    expect(PLAIN.fonts.body).toBe("Arial");
    expect(PLAIN.body.align).toBe("left");
    expect(PLAIN.page).toEqual({ size: "A4", margins: [72, 72, 72, 72] });
    expect(PLAIN.pageNumbers).toMatchObject({ position: "none", format: "{page}" });
  });
});
