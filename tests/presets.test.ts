import { describe, expect, it } from "vitest";
import { compileStyles } from "../src/compile/word";
import { writeDocx } from "../src/docx/writer";
import type { Block } from "../src/model/types";
import { BUILTIN_PRESETS, findPreset, PLAIN } from "../src/presets/builtin";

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
      { kind: "code", language: "", lines: ["x"] },
      { kind: "rule" },
      { kind: "table", align: [undefined], columnWidths: [], header: [{ content: [text] }], rows: [[{ content: [text] }]] },
    ];
    await expect(writeDocx({ title: "t", blocks }, preset)).resolves.toBeInstanceOf(ArrayBuffer);
  });

  it("are found by id, falling back to Plain", () => {
    expect(findPreset("classic").name).toBe("Classic");
    expect(findPreset("gone")).toBe(PLAIN);
    expect(findPreset(undefined)).toBe(PLAIN);
  });
});
