import { describe, expect, it } from "vitest";
import { embeddingRights } from "../src/fonts/permissions";

describe("embeddingRights", () => {
  it("allows installable, preview-and-print and editable fonts", () => {
    for (const fsType of [0x0000, 0x0004, 0x0008]) expect(embeddingRights(fsType)).toEqual({ embed: true, subset: true });
  });

  it("refuses restricted fonts unless a less restrictive bit is also set", () => {
    expect(embeddingRights(0x0002).embed).toBe(false);
    expect(embeddingRights(0x0002 | 0x0004).embed).toBe(true);
  });

  it("refuses fonts that only allow their bitmaps to be embedded", () => {
    expect(embeddingRights(0x0200).embed).toBe(false);
  });

  it("keeps the whole font when subsetting is not allowed", () => {
    expect(embeddingRights(0x0100)).toEqual({ embed: true, subset: false });
  });
});
