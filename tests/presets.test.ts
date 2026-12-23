import { describe, expect, it } from "vitest";
import { compileStyles } from "../src/compile/word";
import { writeDocx } from "../src/docx/writer";
import type { Block } from "../src/model/types";
import { BUILTIN_PRESETS, findPreset, PLAIN } from "../src/presets/builtin";
import { resolveColor } from "../src/presets/colors";

/** WCAG contrast ratio between two colors given as six hex digits. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, b] = [0, 2, 4].map((at) => {
      const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
      return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

describe("built-in presets", () => {
  it("have unique ids", () => {
    const ids = BUILTIN_PRESETS.map((preset) => preset.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(BUILTIN_PRESETS.map((preset) => [preset.name, preset] as const))("%s compiles with every color resolved", (_, preset) => {
    expect(() => compileStyles(preset)).not.toThrow();
  });

  it.each(BUILTIN_PRESETS.map((preset) => [preset.name, preset] as const))("%s writes every kind of block", async (_, preset) => {
    const text = { kind: "text" as const, text: "x", marks: { highlight: true } };
    const blocks: Block[] = [
      { kind: "heading", level: 1, content: [text] },
      { kind: "list", ordered: true, start: 1, items: [{ blocks: [{ kind: "paragraph", content: [text] }] }] },
      { kind: "code", language: "", lines: [[{ text: "x" }]] },
      { kind: "rule" },
      { kind: "table", align: [undefined], columnWidths: [], header: [{ content: [text] }], rows: [[{ content: [text] }]] },
    ];
    await expect(writeDocx({ title: "t", blocks }, preset)).resolves.toBeInstanceOf(ArrayBuffer);
  });

  it.each(BUILTIN_PRESETS.map((preset) => [preset.name, preset] as const))("%s syntax colors read on the code block", (_, preset) => {
    const background = resolveColor(preset, preset.codeBlock.background);
    for (const ref of Object.values(preset.codeBlock.syntax)) {
      expect(contrast(resolveColor(preset, ref), background)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(BUILTIN_PRESETS.map((preset) => [preset.name, preset] as const))("%s leaves pages unnumbered and numbers fit the margin", (_, preset) => {
    expect(preset.pageNumbers).toMatchObject({ position: "none", format: "{page}" });
    expect(preset.pageNumbers.size).toBeLessThan(preset.body.size);
    expect(preset.pageNumbers.size * 2).toBeLessThan(Math.min(preset.page.margins[0], preset.page.margins[2]));
    expect(() => resolveColor(preset, preset.pageNumbers.color)).not.toThrow();
  });

  it("are found by id, falling back to Plain", () => {
    expect(findPreset("classic").name).toBe("Classic");
    expect(findPreset("gone")).toBe(PLAIN);
    expect(findPreset(undefined)).toBe(PLAIN);
  });
});
