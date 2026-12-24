// @vitest-environment jsdom
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { writeDocx } from "../src/docx/writer";
import { escapeHtml, writeHtml } from "../src/html/writer";
import type { Block, DocumentModel } from "../src/model/types";
import { PLAIN } from "../src/presets/builtin";
import type { PageNumberPosition } from "../src/presets/types";

const PNG = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="),
  (c) => c.charCodeAt(0),
);
const text = (value: string, marks = {}) => ({ kind: "text" as const, text: value, marks });
const picture = { kind: "image" as const, src: "x", alt: "Fig <1>", width: 200, height: 100, sized: false, data: { type: "png" as const, bytes: PNG } };

const items = Array.from({ length: 11 }, (_, i) => ({ blocks: [{ kind: "paragraph" as const, content: [text(`item ${i + 1}`)] }] }));
const model: DocumentModel = {
  title: "T & C",
  blocks: [
    { kind: "heading", level: 2, content: [text("Title")] },
    { kind: "paragraph", content: [text("a "), text("b", { bold: true, italic: true }), text(" "), text("x  y", { code: true }), { kind: "break" }, text("site", { href: "https://e.com/?a=1&b=2" })] },
    { kind: "list", ordered: true, start: 1, items: [...items.slice(0, 10), { blocks: [...items[10]!.blocks, { kind: "list", ordered: false, start: 1, items: [{ blocks: [{ kind: "paragraph", content: [text("nested")] }] }] }] }] },
    { kind: "paragraph", content: [picture] },
    { kind: "code", language: "", lines: [[{ text: "  " }, { text: "<tag>", token: "tag" }], []] },
    { kind: "rule" },
    { kind: "table", align: [undefined, "right"], columnWidths: [100, 300], header: [{ content: [text("H1")] }, { content: [text("H2")] }], rows: [[{ content: [text("c")] }]] },
  ],
};

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, "text/html");
}

describe("writeHtml", () => {
  const doc = parse(writeHtml(model, PLAIN));
  const pts = (value: string | null | undefined) => Number(/([\d.]+)pt/.exec(value ?? "")?.[1]);

  it("embeds the compiled CSS and escapes the title", () => {
    expect(doc.title).toBe("T & C");
    expect(doc.querySelector("style")?.textContent).toContain("@page");
  });

  it("leaves screen styles out of the page printed to PDF", () => {
    expect(doc.querySelector("style")?.textContent).not.toContain("@media screen");
    expect(doc.querySelector('meta[name="generator"]')).toBeNull();
  });

  it("adds screen styles to a page saved for a browser and keeps the print styles", () => {
    const saved = parse(writeHtml(model, PLAIN, { screen: true }));
    const css = saved.querySelector("style")?.textContent ?? "";
    expect(css).toContain("@page");
    expect(css).toMatch(/@media screen \{[^]*\.wx-doc \{[^}]*box-shadow/);
    expect(saved.querySelector('meta[name="generator"]')?.getAttribute("content")).toBe("Z-Exporter");
    expect(saved.querySelector('meta[name="viewport"]')).toBeNull();
    expect(saved.querySelector(".wx-doc")?.innerHTML).toBe(doc.querySelector(".wx-doc")?.innerHTML);
  });

  it("writes inline formatting, links and breaks", () => {
    const p = doc.querySelector(".wx-doc > p")!;
    expect(p.querySelector("strong > em")?.textContent).toBe("b");
    expect(p.querySelector("code.wx-code")?.textContent).toBe("x  y");
    expect(p.querySelector("br")).not.toBeNull();
    expect(p.querySelector("a.wx-link")?.getAttribute("href")).toBe("https://e.com/?a=1&b=2");
    expect(writeHtml(model, PLAIN)).toContain('href="https://e.com/?a=1&amp;b=2"');
  });

  it("keeps external links of every scheme", () => {
    const links: DocumentModel = {
      title: "t",
      blocks: [
        {
          kind: "paragraph",
          content: [
            text("mail", { href: "mailto:help@example.com" }),
            text(" phone", { href: "tel:+15551234567" }),
            text(" zotero", { href: "zotero://select/library/items/ABC" }),
            text(" ftp", { href: "ftp://ftp.example.com/pub" }),
            text(" file", { href: "file:///Users/me/doc.pdf" }),
          ],
        },
      ],
    };
    const anchors = [...parse(writeHtml(links, PLAIN)).querySelectorAll("a.wx-link")];
    expect(anchors.map((anchor) => [anchor.textContent, anchor.getAttribute("href")])).toEqual([
      ["mail", "mailto:help@example.com"],
      [" phone", "tel:+15551234567"],
      [" zotero", "zotero://select/library/items/ABC"],
      [" ftp", "ftp://ftp.example.com/pub"],
      [" file", "file:///Users/me/doc.pdf"],
    ]);
  });

  it("gives headings ids and links same-note heading links to them", () => {
    const linked: DocumentModel = {
      title: "t",
      blocks: [
        {
          kind: "paragraph",
          content: [
            text("see "),
            text("some text", { internalLink: true, href: "#Export existing certificates chain and key in p12 format" }),
            text(" and "),
            text("missing", { internalLink: true, href: "#Missing" }),
            text(" and "),
            text("Other note", { internalLink: true }),
          ],
        },
        { kind: "heading", level: 2, content: [text("Export existing certificates chain and key in p12 format")] },
      ],
    };
    const html = parse(writeHtml(linked, PLAIN));
    const heading = html.querySelector("h2")!;
    expect(heading.id).toBe("export-existing-certificates-chain-and-key-in-p12-format");
    const link = html.querySelector("a.wx-link")!;
    expect(link.getAttribute("href")).toBe(`#${heading.id}`);
    expect(link.textContent).toBe("some text");
    expect(link.querySelector(".wx-internal")).toBeNull();
    expect([...html.querySelectorAll("span.wx-internal")].map((span) => span.textContent)).toEqual(["missing", "Other note"]);
  });

  it("numbers list items and places markers in the shared geometry", () => {
    const items = [...doc.querySelectorAll("p.wx-li")];
    expect(items.map((p) => p.querySelector(".wx-marker")?.textContent).slice(0, 11)).toEqual(
      Array.from({ length: 11 }, (_, i) => `${i + 1}.`),
    );
    expect(items[11]?.querySelector(".wx-marker")?.textContent).toBe("◦");
  });

  it("centers a lone picture and gives it the shared size", () => {
    const img = doc.querySelector("p.wx-center img") as HTMLImageElement;
    expect(img.getAttribute("src")).toMatch(/^data:image\/png;base64,/);
    expect(img.alt).toBe("Fig <1>");
    expect(pts(img.style.width)).toBeCloseTo(451.5, 1);
  });

  it("embeds an SVG picture as SVG, so it stays sharp at any zoom", () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"/>');
    const page = new DOMParser().parseFromString(
      writeHtml({ title: "S", blocks: [{ kind: "paragraph", content: [{ ...picture, data: { type: "svg", bytes: svg } }] }] }, PLAIN),
      "text/html",
    );
    const src = page.querySelector("img")!.getAttribute("src")!;
    expect(src).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(atob(src.slice(src.indexOf(",") + 1))).toContain("<svg");
  });

  it("keeps code lines exactly and gives empty lines a height", () => {
    const lines = [...doc.querySelectorAll(".wx-codeline")].map((line) => line.textContent);
    expect(lines).toEqual(["  <tag>", "​"]);
  });

  it("wraps syntax tokens in a span the CSS colors", () => {
    expect(doc.querySelector(".wx-codeline > span.wx-syntax-tag")?.textContent).toBe("<tag>");
    expect(doc.querySelector("style")?.textContent).toMatch(/\.wx-codeline \.wx-syntax-tag \{\s*color: #116329;/);
  });

  it("aligns table columns and repeats the header in thead", () => {
    expect(doc.querySelector("thead th")?.textContent).toBe("H1");
    expect((doc.querySelector("tbody td:nth-child(2)") as HTMLElement).style.textAlign).toBe("right");
  });
});

describe("writeHtml without a page", () => {
  const unpaged = parse(writeHtml(model, PLAIN, { screen: true, paged: false }));
  const css = unpaged.querySelector("style")?.textContent ?? "";

  it("leaves out the paper, the sheet and page breaks and fits a phone's width", () => {
    expect(css).not.toContain("@page");
    expect(css).not.toContain("@media screen");
    expect(css).not.toMatch(/break-/);
    expect(unpaged.querySelector('meta[name="viewport"]')?.getAttribute("content")).toBe("width=device-width, initial-scale=1");
  });

  it("lets code blocks fill the width and keeps list indents", () => {
    const code = unpaged.querySelector(".wx-codeblock") as HTMLElement;
    expect(code.style.width).toBe("");
    expect(pts((unpaged.querySelector("p.wx-li") as HTMLElement).style.paddingLeft)).toBeGreaterThan(0);
  });

  it("spans a full-width table across the window with columns in the shared proportions", () => {
    const table = unpaged.querySelector("table.wx-table") as HTMLElement;
    expect(table.style.width).toBe("100%");
    const cols = [...unpaged.querySelectorAll("table.wx-table col")].map((col) => parseFloat((col as HTMLElement).style.width));
    expect(cols).toEqual([25, 75]);
  });

  it("indents a table inside a list and leaves a content-width table to the browser", () => {
    const listed: DocumentModel = {
      title: "t",
      blocks: [{ kind: "list", ordered: false, start: 1, items: [{ blocks: [{ kind: "paragraph", content: [text("i")] }, model.blocks.at(-1)!] }] }],
    };
    const inList = parse(writeHtml(listed, PLAIN, { paged: false })).querySelector("table.wx-table") as HTMLElement;
    expect(inList.getAttribute("style")).toMatch(/^width: calc\(100% - [\d.]+pt\); margin-left: [\d.]+pt$/);

    const content = { ...PLAIN, table: { ...PLAIN.table, width: "content" as const } };
    const auto = parse(writeHtml(model, content, { paged: false }));
    expect(auto.querySelector("table.wx-table")?.getAttribute("style")).toBeNull();
    expect(auto.querySelector("table.wx-table colgroup")).toBeNull();
  });

  it("spans a lone picture across the window and keeps a size the note set", () => {
    expect((unpaged.querySelector("p.wx-center img") as HTMLElement).getAttribute("style")).toBe("width: 100%");
    const sized: DocumentModel = { title: "t", blocks: [{ kind: "paragraph", content: [{ ...picture, width: 150, sized: true }] }] };
    expect(parse(writeHtml(sized, PLAIN, { paged: false })).querySelector("img")?.getAttribute("style")).toBe("width: 150pt");
    const original = parse(writeHtml(model, PLAIN, { paged: false, imageSizing: "original" }));
    expect(original.querySelector("img")?.getAttribute("style")).toBe("width: 200pt");
  });
});

describe("escapeHtml", () => {
  it("escapes markup characters", () => {
    expect(escapeHtml(`<a href="x">&</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;");
  });
});

describe("the .docx and the HTML share their geometry", () => {
  const blocks = model.blocks as Block[];

  it("for list indents, column widths and picture sizes", async () => {
    const zip = await JSZip.loadAsync(await writeDocx({ title: "t", blocks }, PLAIN));
    const numbering = (await zip.file("word/numbering.xml")!.async("string")) ?? "";
    const document = await zip.file("word/document.xml")!.async("string");
    const html = parse(writeHtml({ title: "t", blocks }, PLAIN));

    // docx adds a default bullet list of its own, so find the level of our decimal list.
    const [, wordLeft, wordHanging] =
      /<w:lvl w:ilvl="0"[^>]*><w:start w:val="1"\/><w:numFmt w:val="decimal"\/>.*?<w:ind w:left="(\d+)" w:hanging="(\d+)"\/>/s.exec(numbering)!;
    const first = html.querySelector("p.wx-li") as HTMLElement;
    expect(pts(first.style.paddingLeft)).toBeCloseTo(Number(wordLeft) / 20, 2);
    expect(pts((first.querySelector(".wx-marker") as HTMLElement).style.width)).toBeCloseTo(Number(wordHanging) / 20, 2);

    const tables = document.match(/<w:tbl>.*?<\/w:tbl>/gs)!;
    const grid = [...tables.at(-1)!.matchAll(/<w:gridCol w:w="(\d+)"\/>/g)].map((m) => Number(m[1]) / 20);
    const cols = [...html.querySelectorAll("table.wx-table col")].map((col) => pts((col as HTMLElement).style.width));
    cols.forEach((width, index) => expect(width).toBeCloseTo(grid[index]!, 1));

    const [, cx] = /<wp:extent cx="(\d+)"/.exec(document)!;
    const img = html.querySelector("img") as HTMLImageElement;
    expect(pts(img.style.width)).toBeCloseTo(Number(cx) / 12700, 1);
  });

  it("shrinks a picture taller than a page to the same size as the Word file", async () => {
    const tall: DocumentModel = { title: "t", blocks: [{ kind: "paragraph", content: [{ ...picture, height: 2000 }] }] };
    const zip = await JSZip.loadAsync(await writeDocx(tall, PLAIN));
    const [, cx, cy] = /<wp:extent cx="(\d+)" cy="(\d+)"/.exec(await zip.file("word/document.xml")!.async("string"))!;
    const img = parse(writeHtml(tall, PLAIN)).querySelector("img") as HTMLImageElement;
    expect(pts(img.style.width)).toBeCloseTo(Number(cx) / 12700, 1);
    expect(pts(img.style.height)).toBeCloseTo(Number(cy) / 12700, 1);
    expect(pts(img.style.height)).toBeLessThan(700);
  });
});

function pts(value: string | null | undefined) {
  return Number(/([\d.]+)pt/.exec(value ?? "")?.[1]);
}

describe("writeHtml page numbers", () => {
  const numbered = (position: PageNumberPosition, format: string) => ({ ...PLAIN, pageNumbers: { ...PLAIN.pageNumbers, position, format } });
  const doc: DocumentModel = { title: "t", blocks: [{ kind: "paragraph", content: [text("x")] }] };

  it("prints no page numbers unless the preset places them", () => {
    expect(writeHtml(doc, PLAIN)).not.toMatch(/@(top|bottom)-/);
  });

  it("prints the format in the page margin box with the page and page counters", () => {
    const html = writeHtml(doc, numbered("bottom-center", "Page {page} of {total}"));
    const box = /@page \{[^}]*@bottom-center \{([^}]*)\}/.exec(html)?.[1];
    expect(box).toContain('content: "Page " counter(page) " of " counter(pages);');
    expect(box).toContain('font-family: "Arial", sans-serif;');
    expect(box).toContain("font-size: 9pt;");
    expect(box).toContain("color: #656d76;");
    expect(box).toContain("text-align: center;");
  });

  it("pads a number at the left or right edge back in line with the text", () => {
    expect(writeHtml(doc, numbered("top-left", "{page}"))).toMatch(/@top-left \{[^}]*padding-left: 2pt;/);
    expect(writeHtml(doc, numbered("top-right", "{page}"))).toMatch(/@top-right \{[^}]*padding-right: 2pt;/);
  });

  it("escapes the format so it can't end the CSS string or the style element", () => {
    const html = writeHtml(doc, numbered("bottom-right", 'a "b" \\ </style>'));
    expect(html).toContain('content: "a \\22 b\\22  \\5C  \\3C /style>";');
    expect(html.match(/<\/style>/g)).toHaveLength(1);
  });

  it("leaves page numbers out of a page without pages and out of Chromium's PDF printing", () => {
    const preset = numbered("bottom-center", "{page}");
    expect(writeHtml(doc, preset, { paged: false })).not.toContain("@bottom-center");
    expect(writeHtml(doc, preset, { pageNumbers: false })).not.toContain("@bottom-center");
  });
});
