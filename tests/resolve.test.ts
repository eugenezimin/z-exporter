import { describe, expect, it } from "vitest";
import { resolveFace, type FaceStyle } from "../src/fonts/resolve";

const face = (subfamily: string, weight: number, italic = false, family = "Example"): FaceStyle => ({ family, subfamily, weight, italic });
const arial = [face("Regular", 400), face("Bold", 700), face("Italic", 400, true), face("Bold Italic", 700, true)];
const pick = (faces: FaceStyle[], bold: boolean, italic: boolean, family = "Example") => resolveFace(faces, { family, bold, italic });

describe("resolveFace", () => {
  it("picks each of the four standard styles by name", () => {
    expect(pick(arial, false, false)?.face.subfamily).toBe("Regular");
    expect(pick(arial, true, false)?.face.subfamily).toBe("Bold");
    expect(pick(arial, false, true)?.face.subfamily).toBe("Italic");
    expect(pick(arial, true, true)?.face.subfamily).toBe("Bold Italic");
  });

  it("prefers Regular over Medium when a family has both, whatever their order", () => {
    expect(pick([face("Medium", 500), face("Regular", 400)], false, false)?.face.subfamily).toBe("Regular");
    expect(pick([face("Medium", 500), face("Bold", 700)], false, false)?.face.subfamily).toBe("Medium");
  });

  it("matches the family name regardless of case and returns nothing for unknown families", () => {
    expect(pick(arial, false, false, " example ")?.face.subfamily).toBe("Regular");
    expect(pick(arial, false, false, "Missing")).toBeUndefined();
  });

  it("trusts style names over weights that fonts get wrong", () => {
    const misnumbered = [face("Thin", 400), face("Light", 500), face("Regular", 600), face("Semibold", 700), face("Bold", 800)];
    expect(pick(misnumbered, false, false)?.face.subfamily).toBe("Regular");
    expect(pick(misnumbered, true, false)?.face.subfamily).toBe("Bold");
  });

  it("falls back to the closest weight in CSS order when no standard name matches", () => {
    const named = [face("Light", 300), face("Medium", 500), face("Black", 900)];
    expect(pick(named, false, false)?.face.subfamily).toBe("Medium");
    expect(pick([face("Light", 300), face("Black", 900)], false, false)?.face.subfamily).toBe("Light");
    expect(pick([face("Light", 300), face("Semibold", 600), face("Black", 900)], true, false)?.face.subfamily).toBe("Black");
  });

  it("fakes bold and italic when the family has no such face", () => {
    const regularOnly = [face("Regular", 400)];
    expect(pick(regularOnly, true, true)).toMatchObject({ syntheticBold: true, syntheticItalic: true });
    const noItalic = [face("Regular", 400), face("Bold", 700)];
    expect(pick(noItalic, true, true)).toMatchObject({ face: { subfamily: "Bold" }, syntheticBold: false, syntheticItalic: true });
  });

  it("prefers an italic face of another weight over slanting an upright one", () => {
    const faces = [face("Regular", 400), face("Light Italic", 300, true)];
    expect(pick(faces, false, true)).toMatchObject({ face: { subfamily: "Light Italic" }, syntheticItalic: false });
  });
});
