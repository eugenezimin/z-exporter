import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { parseFont } from "../src/fonts/sfnt";
import type { Image } from "../src/model/types";
import { writePdf } from "../src/pdf/writer";
import type { LaidOutDocument } from "../src/typeset/document";
import type { FaceChoice, Line } from "../src/typeset/types";
import { sampleFont } from "./helpers/font-builder";
import { buildPng } from "./helpers/png-builder";

const font = parseFont(sampleFont());
const regular: FaceChoice = { font, syntheticBold: false, syntheticItalic: false };
const faked: FaceChoice = { font, syntheticBold: true, syntheticItalic: true };
const picture: Image = {
  kind: "image",
  src: "x.png",
  alt: "",
  width: 20,
  height: 10,
  sized: false,
  data: { type: "png", bytes: buildPng({ width: 2, height: 1, colorType: 2, samples: [255, 0, 0, 0, 255, 0] }) },
};

const line: Line = {
  height: 20,
  baseline: 15,
  width: 60,
  fragments: [
    { kind: "text", x: 0, width: 12.2, text: "AB", face: regular, size: 10, color: "112233" },
    { kind: "text", x: 20, width: 6, text: "A", face: faked, size: 10, color: "112233" },
    { kind: "image", x: 30, width: 20, height: 10, image: picture },
  ],
  decorations: [
    { kind: "background", x: 0, width: 12.2, color: "FFF3A3", ascent: 8, descent: 2 },
    { kind: "underline", x: 0, width: 12.2, color: "112233", y: -1, thickness: 0.5 },
    { kind: "link", x: 0, width: 12.2, href: "https://example.com" },
  ],
};

const laid: LaidOutDocument = {
  width: 595.3,
  height: 841.9,
  pages: [
    {
      items: [
        { kind: "bookmark", level: 1, title: "Intro", x: 72, y: 72 },
        { kind: "line", x: 72, y: 100, line },
        { kind: "rect", x: 72, y: 200, width: 100, height: 50, color: "F6F8FA" },
        { kind: "stroke", x1: 72, y1: 300, x2: 172, y2: 300, width: 1, color: "D0D7DE" },
        { kind: "bookmark", level: 2, title: "Отчёт", x: 72, y: 320 },
      ],
    },
    { items: [{ kind: "bookmark", level: 1, title: "Next", x: 72, y: 72 }] },
  ],
};

const pdf = writePdf(laid, { title: "Quarterly review", created: new Date(Date.UTC(2026, 11, 12, 9, 30, 0)) });
const file = Buffer.from(pdf).toString("latin1");
const streams = [...file.matchAll(/<<([^\n]*?)\/Length (\d+)[^\n]*>>\nstream\n/g)].map((match) => {
  const start = match.index! + match[0].length;
  const body = Buffer.from(pdf).subarray(start, start + Number(match[2]));
  return match[1]!.includes("FlateDecode") || match[0].includes("FlateDecode") ? inflateSync(body).toString("latin1") : "";
});
const firstPage = streams.find((stream) => stream.includes(" Tj ET"))!;

describe("writePdf", () => {
  it("writes one page per laid-out page at the document's size", () => {
    expect(file).toContain("/Type /Pages /Kids [");
    expect(file).toMatch(/\/Count 2 >>/);
    expect(file.match(/\/MediaBox \[0 0 595\.3 841\.9\]/g)).toHaveLength(2);
  });

  it("draws text at its baseline, flipping the page so y grows upward", () => {
    // The baseline is 100 + 15 from the top of an 841.9 pt page.
    expect(firstPage).toContain("BT /F1 10 Tf 0.0667 0.1333 0.2 rg 0 Tr 1 0 0 1 72 726.9 Tm <00020003> Tj ET");
  });

  it("fakes bold with an outline and italic with a slant", () => {
    expect(firstPage).toContain("0.0667 0.1333 0.2 RG 0.25 w 2 Tr 1 0 0.2126 1 92 726.9 Tm <0002> Tj ET");
  });

  it("draws backgrounds under the text and underlines over it", () => {
    const background = firstPage.indexOf("1 0.9529 0.6392 rg 72 724.9 12.2 10 re f");
    const textAt = firstPage.indexOf(" Tj ET");
    const underline = firstPage.indexOf("0.0667 0.1333 0.2 rg 72 725.65 12.2 0.5 re f");
    expect(background).toBeGreaterThanOrEqual(0);
    expect(background).toBeLessThan(textAt);
    expect(underline).toBeGreaterThan(textAt);
  });

  it("draws rectangles and strokes in page coordinates", () => {
    expect(firstPage).toContain("0.9647 0.9725 0.9804 rg 72 591.9 100 50 re f");
    expect(firstPage).toContain("0.8157 0.8431 0.8706 RG 1 w 0 J 72 541.9 m 172 541.9 l S");
  });

  it("places pictures as image objects sitting on the baseline", () => {
    expect(firstPage).toContain("q 20 0 0 10 102 726.9 cm /Im1 Do Q");
    expect(file).toMatch(/\/XObject << \/Im1 \d+ 0 R >>/);
  });

  it("turns links into link annotations over the line", () => {
    expect(file).toContain("/Subtype /Link /Rect [72 721.9 84.2 741.9] /Border [0 0 0] /A << /S /URI /URI (https://example.com) >>");
  });

  it("writes link annotations for every external scheme and escapes the URI string", () => {
    const hrefs = [
      "mailto:help@example.com?subject=Help%20me",
      "tel:+15551234567",
      "obsidian://open?vault=Notes&file=Help",
      "ftp://ftp.example.com/pub",
      "file:///Users/me/doc.pdf",
      "https://example.com/a(b)?x=1&y=2#part",
      "https://example.com/café/路径",
    ];
    const external: LaidOutDocument = {
      width: 595.3,
      height: 841.9,
      pages: [
        {
          items: hrefs.map((href, index) => ({
            kind: "line" as const,
            x: 72,
            y: 100 + index * 30,
            line: { ...line, decorations: [{ kind: "link" as const, x: 0, width: 12.2, href }] },
          })),
        },
      ],
    };
    const data = Buffer.from(writePdf(external, { title: "External links" })).toString("latin1");
    expect(data).toContain("/URI (mailto:help@example.com?subject=Help%20me)");
    expect(data).toContain("/URI (tel:+15551234567)");
    expect(data).toContain("/URI (obsidian://open?vault=Notes&file=Help)");
    expect(data).toContain("/URI (ftp://ftp.example.com/pub)");
    expect(data).toContain("/URI (file:///Users/me/doc.pdf)");
    expect(data).toContain("/URI (https://example.com/a\\(b\\)?x=1&y=2#part)");
    expect(data).toContain("/URI (https://example.com/caf%C3%A9/%E8%B7%AF%E5%BE%84)");
  });

  it("turns links to a heading into GoTo annotations at that heading's destination", () => {
    const internal: LaidOutDocument = {
      width: 595.3,
      height: 841.9,
      pages: [
        {
          items: [
            {
              kind: "line",
              x: 72,
              y: 100,
              line: { ...line, decorations: [{ kind: "link", x: 0, width: 12.2, href: "#Next" }] },
            },
          ],
        },
        { items: [{ kind: "bookmark", level: 1, title: "Next", x: 72, y: 72 }] },
      ],
    };
    const data = Buffer.from(writePdf(internal, { title: "Internal links" })).toString("latin1");
    expect(data).toMatch(
      /\/Subtype \/Link \/Rect \[72 721\.9 84\.2 741\.9\] \/Border \[0 0 0\] \/A << \/S \/GoTo \/D \[\d+ 0 R \/XYZ 72 769\.9 null\] >>/,
    );
  });

  it("leaves a link to a missing heading without an annotation", () => {
    const internal: LaidOutDocument = {
      width: 595.3,
      height: 841.9,
      pages: [
        {
          items: [
            {
              kind: "line",
              x: 72,
              y: 100,
              line: { ...line, decorations: [{ kind: "link", x: 0, width: 12.2, href: "#Missing" }] },
            },
          ],
        },
      ],
    };
    const data = Buffer.from(writePdf(internal, { title: "Internal links" })).toString("latin1");
    expect(data).not.toContain("/Subtype /Link");
  });

  it("builds nested bookmarks from the headings", () => {
    expect(file).toMatch(/\/Type \/Outlines \/First \d+ 0 R \/Last \d+ 0 R \/Count 3/);
    expect(file).toMatch(/\/Title \(Intro\) [^>]*\/First \d+ 0 R/);
    expect(file).toContain("/Title <FEFF041E0442044704510442>");
    expect(file).toContain("/PageMode /UseOutlines");
  });

  it("records the title, the producer and the creation date", () => {
    expect(file).toContain("/Title (Quarterly review) /Producer (Z-Exporter) /CreationDate (D:20261212093000Z)");
    expect(file).toContain("/ViewerPreferences << /DisplayDocTitle true >>");
  });
});
