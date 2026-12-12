import { describe, expect, it } from "vitest";
import { parseFont } from "../src/fonts/sfnt";
import { checksum, extractFace } from "../src/fonts/sfnt-writer";
import { buildCollection } from "./helpers/font-builder";

describe("extractFace", () => {
  const collection = buildCollection([
    { glyphs: [{ advance: 500 }], cmap: new Map(), family: "First" },
    { glyphs: [{ advance: 700 }, { advance: 300 }], cmap: new Map([[0x41, 1]]), family: "Second" },
  ]);

  it("turns one face of a collection into a standalone font file", () => {
    const standalone = parseFont(extractFace(parseFont(collection, 1)));
    expect(standalone.names.family).toBe("Second");
    expect(standalone.advance(standalone.glyphFor(0x41))).toBe(300);
  });

  it("writes a valid checksum adjustment", () => {
    expect(checksum(extractFace(parseFont(collection, 0)))).toBe(0xb1b0afba);
  });
});
