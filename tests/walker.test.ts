// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { walkBlocks } from "../src/walk/walker";

function walk(html: string) {
  const root = document.createElement("div");
  root.innerHTML = html;
  return walkBlocks(root);
}

describe("walkBlocks", () => {
  it("reads headings and skips Obsidian's collapse indicators", () => {
    const blocks = walk(`
      <div class="el-h2"><h2 data-heading="Intro" dir="auto"><div class="heading-collapse-indicator collapse-indicator collapse-icon"><svg></svg></div>Intro</h2></div>
    `);
    expect(blocks).toEqual([{ kind: "heading", level: 2, content: [{ kind: "text", text: "Intro", marks: {} }] }]);
  });

  it("collapses whitespace and keeps inline marks", () => {
    const blocks = walk(`<div class="el-p"><p dir="auto">Some   <strong>bold <em>and italic</em></strong>
      text, <del>gone</del>, <mark>marked</mark> and <code>a  b</code>.</p></div>`);
    expect(blocks).toEqual([
      {
        kind: "paragraph",
        content: [
          { kind: "text", text: "Some ", marks: {} },
          { kind: "text", text: "bold ", marks: { bold: true } },
          { kind: "text", text: "and italic", marks: { bold: true, italic: true } },
          { kind: "text", text: " text, ", marks: {} },
          { kind: "text", text: "gone", marks: { strike: true } },
          { kind: "text", text: ", ", marks: {} },
          { kind: "text", text: "marked", marks: { highlight: true } },
          { kind: "text", text: " and ", marks: {} },
          { kind: "text", text: "a  b", marks: { code: true } },
          { kind: "text", text: ".", marks: {} },
        ],
      },
    ]);
  });

  it("turns soft line breaks into breaks without surrounding spaces", () => {
    const [paragraph] = walk(`<p>first line<br>
      second line</p>`);
    expect(paragraph).toEqual({
      kind: "paragraph",
      content: [
        { kind: "text", text: "first line", marks: {} },
        { kind: "break" },
        { kind: "text", text: "second line", marks: {} },
      ],
    });
  });

  it("distinguishes external links from internal links", () => {
    const [paragraph] = walk(`<p><a class="external-link" href="https://example.com">site</a> and
      <a class="internal-link" data-href="Other note" href="Other note">Other note</a></p>`);
    expect(paragraph).toEqual({
      kind: "paragraph",
      content: [
        { kind: "text", text: "site", marks: { href: "https://example.com" } },
        { kind: "text", text: " and ", marks: {} },
        { kind: "text", text: "Other note", marks: { internalLink: true } },
      ],
    });
  });

  it("reads nested and ordered lists with their start number", () => {
    const [list] = walk(`
      <ol start="3">
        <li data-line="0" dir="auto"><div class="list-collapse-indicator collapse-indicator collapse-icon"></div>three
          <ul>
            <li data-line="1">nested</li>
          </ul>
        </li>
        <li data-line="2">four</li>
      </ol>`);
    expect(list).toEqual({
      kind: "list",
      ordered: true,
      start: 3,
      items: [
        {
          blocks: [
            { kind: "paragraph", content: [{ kind: "text", text: "three", marks: {} }] },
            {
              kind: "list",
              ordered: false,
              start: 1,
              items: [{ blocks: [{ kind: "paragraph", content: [{ kind: "text", text: "nested", marks: {} }] }] }],
            },
          ],
        },
        { blocks: [{ kind: "paragraph", content: [{ kind: "text", text: "four", marks: {} }] }] },
      ],
    });
  });

  it("keeps the paragraphs of loose list items", () => {
    const [list] = walk(`<ul><li><p>first</p><p>second</p></li></ul>`);
    expect(list).toMatchObject({ items: [{ blocks: [{ kind: "paragraph" }, { kind: "paragraph" }] }] });
  });

  it("drops empty paragraphs and frontmatter", () => {
    expect(walk(`<pre class="frontmatter">title: x</pre><p> </p>`)).toEqual([]);
  });
});
