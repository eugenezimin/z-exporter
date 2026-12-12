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

  it("leaves the original preset untouched", () => {
    customizePreset(PLAIN, { fonts: { body: "Georgia" }, justify: true });
    expect(PLAIN.fonts.body).toBe("Arial");
    expect(PLAIN.body.align).toBe("left");
  });
});
