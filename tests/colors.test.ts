import { describe, expect, it } from "vitest";
import { resolveColor } from "../src/presets/colors";
import { PLAIN } from "../src/presets/builtin";

describe("resolveColor", () => {
  it("passes hex colors through without the hash", () => {
    expect(resolveColor(PLAIN, "#a1b2c3")).toBe("A1B2C3");
  });

  it("looks up named colors in the preset", () => {
    expect(resolveColor(PLAIN, "accent")).toBe("2563C9");
  });

  it("rejects unknown names and malformed values", () => {
    expect(() => resolveColor(PLAIN, "nope")).toThrow(/unknown or invalid color "nope"/);
    expect(() => resolveColor(PLAIN, "#abc")).toThrow();
  });
});
