import { describe, expect, it } from "vitest";
import { findHeading, headingSlug, normalizeHeading } from "../src/model/headings";

const headings = [
  { level: 1, title: "Intro", extra: 1 },
  { level: 2, title: "Export existing certificates chain and key in p12 format", extra: 2 },
  { level: 2, title: "Other", extra: 3 },
  { level: 1, title: "Export existing certificates chain and key in p12 format", extra: 4 },
];

describe("headings", () => {
  it("normalizes heading titles by case and the punctuation Obsidian ignores", () => {
    expect(normalizeHeading("  Export: existing, certificates & key  ")).toBe("export existing certificates key");
    expect(headingSlug("Export existing certificates chain and key in p12 format")).toBe(
      "export-existing-certificates-chain-and-key-in-p12-format",
    );
  });

  it("finds the first heading a same-note link names", () => {
    expect(findHeading(headings, "Export existing certificates chain and key in p12 format")).toBe(headings[1]);
    expect(findHeading(headings, "export existing certificates chain and key in p12 format")).toBe(headings[1]);
    expect(findHeading(headings, "Missing")).toBeUndefined();
  });

  it("resolves nested heading paths below their parent's level", () => {
    const nested = [
      { level: 1, title: "Plan" },
      { level: 2, title: "Other" },
      { level: 2, title: "Steps" },
      { level: 3, title: "Details" },
    ];
    expect(findHeading(nested, "Plan#Steps#Details")).toEqual({ level: 3, title: "Details" });
    expect(findHeading(nested, "Plan#Missing#Details")).toBeUndefined();
  });
});
