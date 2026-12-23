import JSZip from "jszip";
import { beforeAll, describe, expect, it } from "vitest";
import { writeDocx } from "../src/docx/writer";
import type { DocumentModel } from "../src/model/types";
import { PLAIN } from "../src/presets/builtin";
import type { PageNumberPosition } from "../src/presets/types";

const text = (value: string, marks = {}) => ({ kind: "text" as const, text: value, marks });

const model: DocumentModel = {
  title: "Sample",
  blocks: [
    { kind: "heading", level: 1, content: [text("Title")] },
    {
      kind: "paragraph",
      content: [
        text("Plain "),
        text("bold", { bold: true }),
        text(" "),
        text("code", { code: true }),
        text(" "),
        text("marked", { highlight: true }),
        { kind: "break" },
        text("site", { href: "https://example.com" }),
        text(" "),
        text("Note", { internalLink: true, href: "#Title" }),
      ],
    },
    {
      kind: "list",
      ordered: true,
      start: 4,
      items: [
        {
          blocks: [
            { kind: "paragraph", content: [text("four")] },
            { kind: "paragraph", content: [text("continued")] },
            { kind: "list", ordered: false, start: 1, items: [{ blocks: [{ kind: "paragraph", content: [text("bullet")] }] }] },
          ],
        },
      ],
    },
  ],
};

let files: Record<string, string>;

beforeAll(async () => {
  const zip = await JSZip.loadAsync(await writeDocx(model, PLAIN));
  files = {};
  for (const name of ["word/document.xml", "word/styles.xml", "word/numbering.xml", "word/_rels/document.xml.rels"]) {
    files[name] = (await zip.file(name)?.async("string")) ?? "";
  }
});

const body = () => files["word/document.xml"]!;
const paragraphs = () => body().match(/<w:p>.*?<\/w:p>|<w:p [^>]*>.*?<\/w:p>/gs) ?? [];

describe("writeDocx", () => {
  it("uses the built-in heading style", () => {
    expect(paragraphs()[0]).toContain('<w:pStyle w:val="Heading1"/>');
  });

  it("formats runs through styles and direct formatting", () => {
    const paragraph = paragraphs()[1]!;
    expect(paragraph).toMatch(/<w:b\/>.*bold/s);
    expect(paragraph).toMatch(/<w:rStyle w:val="InlineCode"\/>.*code/s);
    expect(paragraph).toMatch(/<w:shd [^>]*w:fill="FFF3A3"[^>]*\/>.*marked/s);
    expect(paragraph).toContain("<w:br/>");
    expect(paragraph).toMatch(/<w:rStyle w:val="InternalLink"\/>.*Note/s);
  });

  it("preserves the spaces between runs", () => {
    expect(paragraphs()[1]).toContain('<w:t xml:space="preserve">Plain </w:t>');
  });

  it("writes external links as hyperlinks with relationships", () => {
    expect(paragraphs()[1]).toMatch(/<w:hyperlink [^>]*r:id="[^"]+".*site/s);
    expect(files["word/_rels/document.xml.rels"]).toContain('Target="https://example.com"');
  });

  it("writes external links of every scheme, keeping their text and target", async () => {
    const links: DocumentModel = {
      title: "t",
      blocks: [
        {
          kind: "paragraph",
          content: [
            text("mail", { href: "mailto:help@example.com?subject=Help%20me" }),
            text(" phone", { href: "tel:+15551234567" }),
            text(" vault", { href: "obsidian://open?vault=Notes&file=Help" }),
            text(" ftp", { href: "ftp://ftp.example.com/pub" }),
            text(" file", { href: "file:///Users/me/doc.pdf" }),
          ],
        },
      ],
    };
    const zip = await JSZip.loadAsync(await writeDocx(links, PLAIN));
    const document = (await zip.file("word/document.xml")?.async("string")) ?? "";
    const rels = (await zip.file("word/_rels/document.xml.rels")?.async("string")) ?? "";
    expect(document.match(/<w:hyperlink [^>]*r:id="[^"]+"/g)).toHaveLength(5);
    expect(document).toMatch(/<w:hyperlink [^>]*>.*?<w:t[^>]*>mail<\/w:t>/s);
    expect(rels).toContain('Target="mailto:help@example.com?subject=Help%20me"');
    expect(rels).toContain('Target="tel:+15551234567"');
    expect(rels).toContain('Target="obsidian://open?vault=Notes&amp;file=Help"');
    expect(rels).toContain('Target="ftp://ftp.example.com/pub"');
    expect(rels).toContain('Target="file:///Users/me/doc.pdf"');
  });

  it("bookmarks headings and links same-note heading links to them", () => {
    const heading = paragraphs()[0]!;
    const bookmark = /<w:bookmarkStart w:name="([^"]+)" w:id="(\d+)"\/>/.exec(heading)!;
    expect(bookmark).not.toBeNull();
    expect(heading).toContain(`<w:bookmarkEnd w:id="${bookmark[2]}"/>`);
    const paragraph = paragraphs()[1]!;
    const link = /<w:hyperlink [^>]*w:anchor="([^"]+)"[^>]*>(.*?)<\/w:hyperlink>/s.exec(paragraph)!;
    expect(link?.[1]).toBe(bookmark[1]);
    expect(link?.[2]).toMatch(/<w:rStyle w:val="InternalLink"\/>.*Note/s);
    expect(link?.[0]).not.toContain("r:id=");
    expect(files["word/_rels/document.xml.rels"]).not.toContain("#Title");
  });

  it("leaves links to missing headings or other notes as unlinked styled text", async () => {
    const links: DocumentModel = {
      title: "t",
      blocks: [
        {
          kind: "paragraph",
          content: [
            text("missing", { internalLink: true, href: "#Missing" }),
            text(" and "),
            text("Other note", { internalLink: true }),
            text(" and "),
            text("alias", { internalLink: true, href: "#Title" }),
          ],
        },
        { kind: "heading", level: 1, content: [text("Title")] },
      ],
    };
    const zip = await JSZip.loadAsync(await writeDocx(links, PLAIN));
    const document = (await zip.file("word/document.xml")?.async("string")) ?? "";
    const paragraph = /<w:p>.*?<\/w:p>/s.exec(document)![0];
    expect(paragraph.match(/<w:hyperlink /g)).toHaveLength(1);
    expect(paragraph).toMatch(/<w:rStyle w:val="InternalLink"\/>.*missing/s);
    expect(paragraph).toMatch(/<w:rStyle w:val="InternalLink"\/>.*Other note/s);
    expect(paragraph).toMatch(/<w:hyperlink [^>]*w:anchor="heading_1"[^>]*><w:r><w:rPr><w:rStyle w:val="InternalLink"\/><\/w:rPr><w:t[^>]*>alias<\/w:t>/s);
  });

  it("numbers list items and indents continuation paragraphs", () => {
    const [, , head, continued, nested] = paragraphs();
    expect(head).toMatch(/<w:ilvl w:val="0"\/>/);
    expect(continued).not.toContain("<w:numPr>");
    expect(continued).toContain('w:left="290"');
    expect(nested).toMatch(/<w:ilvl w:val="1"\/>/);
  });

  it("keeps the ordered list's start number", () => {
    expect(files["word/numbering.xml"]).toContain('<w:start w:val="4"/>');
  });

  it("keeps justified lines that end in a manual break from stretching", async () => {
    const zip = await JSZip.loadAsync(await writeDocx(model, PLAIN));
    expect(await zip.file("word/settings.xml")?.async("string")).toContain("<w:doNotExpandShiftReturn/>");
  });

  it("stores the preset's body defaults with exact line spacing", () => {
    const styles = files["word/styles.xml"]!;
    expect(styles).toMatch(/<w:docDefaults>.*w:line="330".*w:lineRule="exact"/s);
    expect(styles).toContain('w:ascii="Arial"');
  });

  it("widens the marker box smoothly for two-digit numbers", async () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ blocks: [{ kind: "paragraph" as const, content: [text(`item ${i + 1}`)] }] }));
    const zip = await JSZip.loadAsync(await writeDocx({ title: "t", blocks: [{ kind: "list", ordered: true, start: 1, items }] }, PLAIN));
    const numbering = (await zip.file("word/numbering.xml")?.async("string")) ?? "";
    expect(numbering).toMatch(/<w:lvl w:ilvl="0"[^>]*>.*?<w:ind w:left="410" w:hanging="410"\/>/s);
  });

  it("uses the given text measurer for marker widths", async () => {
    const list = { kind: "list" as const, ordered: true, start: 1, items: [{ blocks: [] }] };
    const zip = await JSZip.loadAsync(await writeDocx({ title: "t", blocks: [list] }, PLAIN, { measureText: () => 30 }));
    const numbering = (await zip.file("word/numbering.xml")?.async("string")) ?? "";
    expect(numbering).toMatch(/<w:lvl w:ilvl="0"[^>]*>.*?<w:ind w:left="700" w:hanging="700"\/>/s);
  });

  describe("page numbers", () => {
    const numbered = (position: PageNumberPosition, format: string) => ({ ...PLAIN, pageNumbers: { ...PLAIN.pageNumbers, position, format } });
    const parts = async (preset: typeof PLAIN) => {
      const zip = await JSZip.loadAsync(await writeDocx(model, preset));
      const read = async (pattern: RegExp) => {
        const name = Object.keys(zip.files).find((file) => pattern.test(file));
        return name ? await zip.file(name)!.async("string") : undefined;
      };
      return { document: (await zip.file("word/document.xml")!.async("string"))!, header: await read(/^word\/header\d*\.xml$/), footer: await read(/^word\/footer\d*\.xml$/) };
    };

    it("adds no header or footer unless the preset places the numbers", async () => {
      const { header, footer } = await parts(PLAIN);
      expect(header).toBeUndefined();
      expect(footer).toBeUndefined();
    });

    it("writes the format into the footer with live page and page count fields", async () => {
      const { footer, header, document } = await parts(numbered("bottom-center", "Page {page} of {total}"));
      expect(header).toBeUndefined();
      expect(footer).toContain('<w:jc w:val="center"/>');
      const fields = [...footer!.matchAll(/<w:instrText[^>]*>([^<]*)<\/w:instrText>|<w:t[^>]*>([^<]*)<\/w:t>/g)].map((match) =>
        (match[1] ?? match[2])!.trim(),
      );
      expect(fields).toEqual(["Page", "PAGE", "of", "NUMPAGES"]);
      expect(footer).toContain('w:ascii="Arial"');
      expect(footer).toContain('<w:sz w:val="18"/>');
      expect(footer).toContain('<w:color w:val="656D76"/>');
      expect(footer).toMatch(/w:line="216" w:lineRule="exact"/);
      // The 10.8 pt line is centered in the 72 pt margin: (72 - 10.8) / 2 = 30.6 pt from the edge.
      expect(document).toMatch(/<w:pgMar [^>]*w:footer="612"/);
    });

    it("puts numbers in the top margin into the header, aligned as chosen", async () => {
      const { footer, header, document } = await parts(numbered("top-right", "{page}"));
      expect(footer).toBeUndefined();
      expect(header).toContain('<w:jc w:val="right"/>');
      expect(header).toContain("PAGE");
      expect(document).toMatch(/<w:pgMar [^>]*w:header="612"/);
    });
  });
});
