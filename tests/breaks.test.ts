import { describe, expect, it } from "vitest";
import { breakOpportunities } from "../src/typeset/breaks";

/** The text split at every break opportunity, which reads more clearly than positions. */
const pieces = (text: string) => {
  const result: string[] = [];
  let start = 0;
  for (const at of [...breakOpportunities(text), text.length]) {
    result.push(text.slice(start, at));
    start = at;
  }
  return result;
};

describe("breakOpportunities", () => {
  it("breaks after a run of spaces, keeping the spaces with the word before them", () => {
    expect(pieces("one two  three")).toEqual(["one ", "two  ", "three"]);
  });

  it("never breaks at a no-break space", () => {
    expect(pieces("10 km away")).toEqual(["10 km ", "away"]);
  });

  it("breaks after hyphens and dashes between letters or digits", () => {
    expect(pieces("well-known 2020–2026 now—then")).toEqual(["well-", "known ", "2020–", "2026 ", "now—", "then"]);
  });

  it("does not break after a leading minus sign", () => {
    expect(pieces("from -5 to 5")).toEqual(["from ", "-5 ", "to ", "5"]);
  });

  it("breaks after zero-width spaces and soft hyphens", () => {
    expect(pieces("a​b ex­ample")).toEqual(["a​", "b ", "ex­", "ample"]);
  });

  it("breaks between ideographs", () => {
    expect(pieces("日本語")).toEqual(["日", "本", "語"]);
  });

  it("counts positions in UTF-16 code units, past characters outside the BMP", () => {
    expect(breakOpportunities("😀 a")).toEqual([3]);
  });
});
