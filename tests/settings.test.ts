import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, loadSettings } from "../src/settings";

describe("loadSettings", () => {
  it("uses the defaults when nothing was saved", () => {
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("fills in settings missing from the saved data", () => {
    expect(loadSettings({ presetId: "classic", imageSizing: "original" })).toEqual({
      format: "docx",
      pdfEngine: "builtin",
      presetId: "classic",
      imageSizing: "original",
      fonts: { body: "", heading: "", mono: "" },
      justify: false,
      paperSize: "",
      orientation: "portrait",
      htmlPageSizing: true,
      pageNumberPosition: "none",
      pageNumberFormat: "{page}",
      destinations: { notes: {}, folders: {} },
    });
  });

  it("keeps saved fonts and fills missing roles", () => {
    expect(loadSettings({ fonts: { body: "Georgia" } as never }).fonts).toEqual({ body: "Georgia", heading: "", mono: "" });
  });

  it("keeps a saved format and falls back to Word for one it doesn't know", () => {
    expect(loadSettings({ format: "html" }).format).toBe("html");
    expect(loadSettings({ format: "odt" as never }).format).toBe("docx");
  });

  it("keeps page sizing for HTML unless it was turned off", () => {
    expect(loadSettings({}).htmlPageSizing).toBe(true);
    expect(loadSettings({ htmlPageSizing: false }).htmlPageSizing).toBe(false);
    expect(loadSettings({ htmlPageSizing: "no" as never }).htmlPageSizing).toBe(true);
  });

  it("falls back to the default PDF engine when a saved value is no longer offered", () => {
    expect(loadSettings({ pdfEngine: "chromium" as never }).pdfEngine).toBe("builtin");
    expect(loadSettings({ pdfEngine: "chrome" }).pdfEngine).toBe("chrome");
  });

  it("keeps saved page numbers and drops a position it doesn't know", () => {
    expect(loadSettings({ pageNumberPosition: "bottom-right", pageNumberFormat: "Page {page} of {total}" })).toMatchObject({
      pageNumberPosition: "bottom-right",
      pageNumberFormat: "Page {page} of {total}",
    });
    expect(loadSettings({ pageNumberPosition: "middle" as never, pageNumberFormat: 3 as never })).toMatchObject({
      pageNumberPosition: "none",
      pageNumberFormat: "{page}",
    });
  });

  it("keeps a saved paper and orientation and drops values it doesn't know", () => {
    expect(loadSettings({ paperSize: "Legal", orientation: "landscape" })).toMatchObject({ paperSize: "Legal", orientation: "landscape" });
    expect(loadSettings({ paperSize: "Foolscap" as never, orientation: "sideways" as never })).toMatchObject({
      paperSize: "",
      orientation: "portrait",
    });
  });
});
