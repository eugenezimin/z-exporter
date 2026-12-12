import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, loadSettings } from "../src/settings";

describe("loadSettings", () => {
  it("uses the defaults when nothing was saved", () => {
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("fills in settings missing from the saved data", () => {
    expect(loadSettings({ presetId: "classic", imageSizing: "original" })).toEqual({
      format: "docx",
      pdfEngine: "chromium",
      presetId: "classic",
      imageSizing: "original",
      fonts: { body: "", heading: "", mono: "" },
      justify: false,
      destinations: { notes: {}, folders: {} },
    });
  });

  it("keeps saved fonts and fills missing roles", () => {
    expect(loadSettings({ fonts: { body: "Georgia" } as never }).fonts).toEqual({ body: "Georgia", heading: "", mono: "" });
  });
});
