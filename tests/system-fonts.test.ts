import { describe, expect, it } from "vitest";
import { mergeFamilies } from "../src/fonts/system-fonts";

describe("mergeFamilies", () => {
  it("merges faces of one family, sorts by name and hides system families", () => {
    expect(
      mergeFamilies([
        { family: "Menlo", monospace: true },
        { family: "Arial", monospace: false },
        { family: "Menlo", monospace: false },
        { family: ".SF NS", monospace: false },
      ]),
    ).toEqual([
      { name: "Arial", monospace: false },
      { name: "Menlo", monospace: true },
    ]);
  });

  it("treats families named like code fonts as monospace", () => {
    expect(mergeFamilies([{ family: "VictorMono Nerd Font", monospace: false }])).toEqual([
      { name: "VictorMono Nerd Font", monospace: true },
    ]);
    expect(mergeFamilies([{ family: "Monotype Corsiva", monospace: false }])[0]?.monospace).toBe(false);
  });
});
