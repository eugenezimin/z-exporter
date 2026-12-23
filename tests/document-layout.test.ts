import { describe, expect, it } from "vitest";
import type { Block, DocumentModel, Inline } from "../src/model/types";
import { PLAIN } from "../src/presets/builtin";
import type { PageNumberPosition } from "../src/presets/types";
import { layoutDocument } from "../src/typeset/document";
import type { PageItem } from "../src/typeset/paginate";
import type { FaceChoice, FontSource, TextFragment, TypesetFont } from "../src/typeset/types";

/** Every character is half an em wide: 5.5 pt at the body's 11 pt. */
const mono: TypesetFont = {
  glyphFor: (code) => code,
  advance: () => 500,
  unitsPerEm: 1000,
  ascender: 800,
  descender: -200,
  underlinePosition: -100,
  underlineThickness: 50,
  strikeoutPosition: 300,
  strikeoutSize: 50,
};
const face: FaceChoice = { font: mono, syntheticBold: false, syntheticItalic: false };
const fonts: FontSource = { face: () => face, fallbacks: [] };
const text = (value: string): Inline => ({ kind: "text", text: value, marks: {} });
const paragraph = (value: string): Block => ({ kind: "paragraph", content: [text(value)] });
const layout = (blocks: Block[]) => layoutDocument({ title: "t", blocks } as DocumentModel, PLAIN, fonts, { imageSizing: "full" });

const lines = (items: PageItem[]) => items.filter((item): item is Extract<PageItem, { kind: "line" }> => item.kind === "line");
const firstText = (item: Extract<PageItem, { kind: "line" }>) => (item.line.fragments[0] as TextFragment | undefined)?.text;

const numbered = (position: PageNumberPosition, format: string) => ({
  ...PLAIN,
  pageNumbers: { ...PLAIN.pageNumbers, position, format },
});

describe("layoutDocument", () => {
  it("uses Word's A4 page and the preset's margins", () => {
    const result = layout([paragraph("Hello")]);
    expect([result.width, result.height]).toEqual([595.3, 841.9]);
    expect(lines(result.pages[0]!.items)[0]).toMatchObject({ x: 72, y: 72 });
  });

  it("lays out a landscape page with the text as wide as the turned page allows", () => {
    const preset = { ...PLAIN, page: { ...PLAIN.page, orientation: "landscape" as const } };
    const result = layoutDocument({ title: "t", blocks: [paragraph("Hello")] } as DocumentModel, preset, fonts, { imageSizing: "full" });
    expect([result.width, result.height]).toEqual([841.9, 595.3]);
  });

  it("drops a heading's space before at the top of the page and adds its space after", () => {
    const [heading, body] = lines(layout([{ kind: "heading", level: 1, content: [text("Title")] }, paragraph("Body")]).pages[0]!.items);
    expect(heading!.y).toBe(72);
    // 22 pt at 1.25 is a 27.5 pt line, then the heading's 10 pt after.
    expect(body!.y).toBeCloseTo(72 + 27.5 + 10, 6);
  });

  it("marks where each heading starts, with its level and plain text", () => {
    const heading: Block = { kind: "heading", level: 2, content: [text("Plan "), { kind: "text", text: "B", marks: { bold: true } }] };
    const bookmark = layout([paragraph("intro"), heading]).pages[0]!.items.find((item) => item.kind === "bookmark");
    expect(bookmark).toMatchObject({ kind: "bookmark", level: 2, title: "Plan B", x: 72 });
  });

  it("sizes list markers from the widest number and hangs them before the item text", () => {
    const items = Array.from({ length: 12 }, (_, index) => ({ blocks: [paragraph(`item ${index + 1}`)] }));
    const page = layout([{ kind: "list", ordered: true, start: 1, items }]).pages[0]!;
    const drawn = lines(page.items);
    const [firstItem, firstMarker] = drawn;
    // "12." is three characters of 5.5 pt, plus the 5 pt gap: a 21.5 pt marker box.
    expect(firstItem).toMatchObject({ x: 72 + 21.5 });
    expect(firstMarker).toMatchObject({ x: 72 });
    expect(firstText(firstMarker!)).toBe("1.");
    expect(firstText(drawn.at(-1)!)).toBe("12.");
  });

  it("puts code in a shaded, bordered box followed by the preset's spacer", () => {
    const page = layout([{ kind: "code", language: "", lines: [[{ text: "one" }], [{ text: "two" }]] }, paragraph("after")]).pages[0]!;
    const box = page.items.find((item) => item.kind === "rect");
    // Two 13.775 pt lines (9.5 pt at 1.45) and 8 pt of padding above and below.
    expect(box).toMatchObject({ x: 72, y: 72, width: expect.closeTo(451.3, 6), color: "F6F8FA" });
    expect((box as { height: number }).height).toBeCloseTo(2 * 13.775 + 16, 6);
    const code = lines(page.items).filter((item) => item.x === 82);
    expect(code.map(firstText)).toEqual(["one", "two"]);
    const after = lines(page.items).find((item) => firstText(item) === "after")!;
    expect(after.y).toBeCloseTo(72 + 2 * 13.775 + 16 + 10, 6);
  });

  it("colors code tokens with the preset's syntax palette and leaves other code in the block color", () => {
    const code: Block = { kind: "code", language: "js", lines: [[{ text: "let", token: "keyword" }, { text: " x" }]] };
    const [line] = lines(layout([code]).pages[0]!.items);
    expect(line!.line.fragments.map((fragment) => [(fragment as TextFragment).text, (fragment as TextFragment).color])).toEqual([
      ["let", "CF222E"],
      [" x", "1F2328"],
    ]);
  });

  it("draws a rule as a line with the preset's spacing", () => {
    const stroke = layout([{ kind: "rule" }]).pages[0]!.items.find((item) => item.kind === "stroke");
    expect(stroke).toMatchObject({ x1: 72, x2: 72 + 451.3, y1: 72 + 12 + 1 + 0.5, width: 1, color: "D0D7DE" });
  });

  it("lays tables out on the shared column widths and repeats the header on the next page", () => {
    const table: Block = {
      kind: "table",
      align: [undefined, "right"],
      columnWidths: [100, 300],
      header: [{ content: [text("Name")] }, { content: [text("Value")] }],
      rows: Array.from({ length: 60 }, (_, index) => [{ content: [text(`r${index}`)] }, { content: [text(String(index))] }]),
    };
    const result = layout([table]);
    expect(result.pages.length).toBeGreaterThan(1);
    for (const page of result.pages) {
      const header = page.items.find((item) => item.kind === "rect");
      expect(header).toMatchObject({ x: 72, y: 72, color: "F6F8FA" });
    }
    const valueCell = lines(result.pages[0]!.items).find((item) => firstText(item) === "Value")!;
    // The second column starts after the first, stretched to the text width in a 1:3 ratio.
    expect(valueCell.x).toBeCloseTo(72 + 451.3 / 4 + 6, 6);
  });

  it("keeps everything that fits inside the page's text area", () => {
    const result = layout(Array.from({ length: 120 }, (_, index) => paragraph(`Paragraph ${index}`)));
    expect(result.pages.length).toBeGreaterThan(2);
    for (const page of result.pages) {
      for (const item of lines(page.items)) expect(item.y + item.line.height).toBeLessThanOrEqual(841.9 - 72 + 1e-6);
    }
  });

  it("stretches a picture that stands alone across the text width", () => {
    const picture: Inline = { kind: "image", src: "x", alt: "", width: 100, height: 50, sized: false, data: { type: "png", bytes: new Uint8Array() } };
    const [line] = lines(layout([{ kind: "paragraph", content: [picture] }]).pages[0]!.items);
    expect(line!.line.fragments[0]).toMatchObject({ kind: "image", x: expect.closeTo(0, 0) });
    expect((line!.line.fragments[0] as { width: number }).width).toBeCloseTo(451.5, 1);
  });

  it("shrinks a picture taller than the page so that it ends above the bottom margin", () => {
    const picture: Inline = { kind: "image", src: "x", alt: "", width: 300, height: 3000, sized: false, data: { type: "png", bytes: new Uint8Array() } };
    const result = layout([paragraph("Before"), { kind: "paragraph", content: [picture] }]);
    const placed = result.pages.flatMap((page) => lines(page.items)).find((item) => item.line.fragments[0]?.kind === "image")!;
    const image = placed.line.fragments[0] as { width: number; height: number };
    expect(image.width / image.height).toBeCloseTo(0.1, 2);
    expect(placed.y + placed.line.height).toBeLessThanOrEqual(result.height - 72);
  });

  describe("page numbers", () => {
    const blocks = Array.from({ length: 120 }, (_, index) => paragraph(`Paragraph ${index}`));
    const numberLines = (preset: ReturnType<typeof numbered>) =>
      layoutDocument({ title: "t", blocks } as DocumentModel, preset, fonts, { imageSizing: "full" }).pages.map(
        (page) => lines(page.items).at(-1)!,
      );

    it("leaves pages unnumbered unless the preset places the numbers", () => {
      const result = layoutDocument({ title: "t", blocks } as DocumentModel, PLAIN, fonts, { imageSizing: "full" });
      for (const page of result.pages) expect(lines(page.items).every((item) => item.y >= 72 && item.y < 841.9 - 72)).toBe(true);
    });

    it("writes every page's number with the number of pages, centered in the bottom margin", () => {
      const numbers = numberLines(numbered("bottom-center", "Page {page} of {total}"));
      expect(numbers.length).toBeGreaterThan(1);
      numbers.forEach((item, index) => {
        const text = `Page ${index + 1} of ${numbers.length}`;
        expect(firstText(item)).toBe(text);
        // 4.5 pt a character at 9 pt, centered on the 451.3 pt text column that starts at 72 pt.
        expect(item.x + item.line.fragments[0]!.x).toBeCloseTo(72 + (451.3 - text.length * 4.5) / 2, 1);
        // The 10.8 pt line sits halfway down the 72 pt bottom margin.
        expect(item.y + item.line.height / 2).toBeCloseTo(841.9 - 36, 1);
      });
    });

    it("sets the numbers in the preset's size and color at the left or right of the top margin", () => {
      const [left] = numberLines(numbered("top-left", "{page}"));
      expect(left!.y + left!.line.height / 2).toBeCloseTo(36, 1);
      expect(left!.x + left!.line.fragments[0]!.x).toBeCloseTo(72, 1);
      expect(left!.line.fragments[0]).toMatchObject({ size: 9, color: "656D76" });
      const [right] = numberLines(numbered("top-right", "{page}"));
      expect(right!.x + right!.line.fragments[0]!.x + 4.5).toBeCloseTo(72 + 451.3, 1);
    });
  });
});
