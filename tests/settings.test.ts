import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, loadSettings } from "../src/settings";

describe("loadSettings", () => {
  it("uses the defaults when nothing was saved", () => {
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("fills in settings that older versions didn't save", () => {
    expect(loadSettings({ presetId: "classic", imageSizing: "original" })).toEqual({
      format: "docx",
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
