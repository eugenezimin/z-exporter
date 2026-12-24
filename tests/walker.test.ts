// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { Block } from "../src/model/types";
import { localizeSelfLinks, walkBlocks } from "../src/walk/walker";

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

  it("keeps external links a reader can follow and leaves Obsidian-only anchors unlinked", () => {
    const [paragraph] = walk(`<p>
      <a class="external-link" href="mailto:help@example.com?subject=Help%20me">mail</a><br>
      <a class="external-link" href="tel:+15551234567">call</a><br>
      <a class="external-link" href="obsidian://open?vault=Notes&amp;file=Help">vault</a><br>
      <a class="external-link" href="ftp://ftp.example.com/pub">ftp</a><br>
      <a class="external-link" href="file:///Users/me/doc.pdf">file</a><br>
      <a class="external-link" href="https://example.com/a(b)?x=1&amp;y=2#part">web</a><br>
      <a href="https://raw.example.com">raw</a><br>
      <a class="external-link" data-href="zotero://select/library/items/ABC">zotero</a><br>
      <a class="external-link" href="javascript:alert(1)">script</a><br>
      <a class="external-link" href="OBSIDIAN://open?vault=Notes">Vault</a><br>
      <a class="tag" href="#tag">#tag</a><br>
      <a class="footnote-link" href="#fn-1">[1]</a>
    </p>`);
    const content = paragraph?.kind === "paragraph" ? paragraph.content : [];
    const links = content.filter((inline) => inline.kind === "text" && inline.text.trim() !== "");
    expect(links.map((inline) => (inline.kind === "text" ? [inline.text, inline.marks] : []))).toEqual([
      ["mail", { href: "mailto:help@example.com?subject=Help%20me" }],
      ["call", { href: "tel:+15551234567" }],
      ["vault", {}],
      ["ftp", { href: "ftp://ftp.example.com/pub" }],
      ["file", { href: "file:///Users/me/doc.pdf" }],
      ["web", { href: "https://example.com/a(b)?x=1&y=2#part" }],
      ["raw", { href: "https://raw.example.com" }],
      ["zotero", { href: "zotero://select/library/items/ABC" }],
      ["script", {}],
      ["Vault", {}],
      ["#tag", {}],
      ["[1]", {}],
    ]);
  });

  it("leaves block references styled as links but without a target", () => {
    const [paragraph] = walk(`<p><a class="internal-link" data-href="#^a1b2c3" href="#^a1b2c3">the block</a></p>`);
    expect(paragraph).toEqual({
      kind: "paragraph",
      content: [{ kind: "text", text: "the block", marks: { internalLink: true } }],
    });
  });

  it("keeps the heading target of a link into the same note, with or without a custom text", () => {
    const [paragraph] = walk(`<p><a class="internal-link" data-href="#Export existing certificates chain and key in p12 format" href="#Export existing certificates chain and key in p12 format">Export existing certificates chain and key in p12 format</a>
      <a class="internal-link" data-href="#Export existing certificates chain and key in p12 format" href="#Export existing certificates chain and key in p12 format">some text</a></p>`);
    expect(paragraph).toEqual({
      kind: "paragraph",
      content: [
        {
          kind: "text",
          text: "Export existing certificates chain and key in p12 format",
          marks: { internalLink: true, href: "#Export existing certificates chain and key in p12 format" },
        },
        { kind: "text", text: " ", marks: {} },
        {
          kind: "text",
          text: "some text",
          marks: { internalLink: true, href: "#Export existing certificates chain and key in p12 format" },
        },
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

  it("reads horizontal rules", () => {
    expect(walk(`<div class="el-hr"><hr></div>`)).toEqual([{ kind: "rule" }]);
  });

  it("keeps code block lines exactly and ignores the copy button", () => {
    const blocks = walk(`<div class="el-pre"><pre class="language-markdown"><code class="language-markdown is-loaded"><span class="token title"># Title</span>
| a |	b |
    indented
</code><button class="copy-code-button">Copy</button></pre></div>`);
    expect(blocks).toEqual([
      {
        kind: "code",
        language: "markdown",
        lines: [[{ text: "# Title", token: "keyword" }], [{ text: "| a |    b |" }], [{ text: "    indented" }]],
      },
    ]);
  });

  it("colors code by the innermost Prism token, letting punctuation take the token around it", () => {
    const [block] = walk(`<pre><code class="language-js"><span class="token keyword">const</span> s <span class="token operator">=</span> <span class="token template-string"><span class="token string">\`a </span><span class="token interpolation"><span class="token interpolation-punctuation punctuation">\${</span>x<span class="token interpolation-punctuation punctuation">}</span></span><span class="token string">\`</span></span><span class="token punctuation">;</span></code></pre>`);
    expect(block).toEqual({
      kind: "code",
      language: "js",
      lines: [
        [
          { text: "const", token: "keyword" },
          { text: " s = " },
          { text: "`a ", token: "string" },
          { text: "\${x}" },
          { text: "`", token: "string" },
          { text: ";" },
        ],
      ],
    });
  });

  it("carries a token across the lines it spans and ignores spans that aren't Prism's", () => {
    const [block] = walk(`<pre><code class="language-html"><span class="token comment">&lt;!-- one
two --&gt;</span>
<span class="token tag"><span class="token tag"><span class="token punctuation">&lt;</span>a</span> <span class="token attr-name">href</span><span class="token attr-value"><span class="token punctuation attr-equals">=</span><span class="token punctuation">"</span>x<span class="token punctuation">"</span></span><span class="token punctuation">&gt;</span></span><span class="tag">#t</span></code></pre>`);
    expect(block).toMatchObject({
      lines: [
        [{ text: "<!-- one", token: "comment" }],
        [{ text: "two -->", token: "comment" }],
        [
          { text: "<a ", token: "tag" },
          { text: "href", token: "attribute" },
          { text: '="x"', token: "string" },
          { text: ">", token: "tag" },
          { text: "#t" },
        ],
      ],
    });
  });

  it("reads tables with header, alignment and cell formatting", () => {
    const [table] = walk(`<div class="el-table"><table>
      <thead><tr><th dir="auto">Name</th><th style="text-align: center;">Value</th></tr></thead>
      <tbody>
        <tr><td><strong>one</strong></td><td style="text-align: center;">1<br>uno</td></tr>
        <tr><td>two</td><td></td></tr>
      </tbody></table></div>`);
    expect(table).toEqual({
      kind: "table",
      align: [undefined, "center"],
      columnWidths: [],
      header: [
        { content: [{ kind: "text", text: "Name", marks: {} }] },
        { content: [{ kind: "text", text: "Value", marks: {} }] },
      ],
      rows: [
        [
          { content: [{ kind: "text", text: "one", marks: { bold: true } }] },
          { content: [{ kind: "text", text: "1", marks: {} }, { kind: "break" }, { kind: "text", text: "uno", marks: {} }] },
        ],
        [{ content: [{ kind: "text", text: "two", marks: {} }] }, { content: [] }],
      ],
    });
  });

  it("measures rendered column widths in points", () => {
    const root = document.createElement("div");
    root.innerHTML = `<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody></tbody></table>`;
    const [first, second] = Array.from(root.querySelectorAll("th"));
    first!.getBoundingClientRect = () => ({ width: 200 }) as DOMRect;
    second!.getBoundingClientRect = () => ({ width: 400 }) as DOMRect;
    expect(walkBlocks(root)[0]).toMatchObject({ columnWidths: [150, 300] });
  });

  it("reads images with their rendered size in points", () => {
    const [paragraph] = walk(`<p><img alt="Figure 1" src="app://local/diagrams/one.png?123" width="640" height="320"></p>`);
    expect(paragraph).toEqual({
      kind: "paragraph",
      content: [{ kind: "image", src: "app://local/diagrams/one.png?123", alt: "Figure 1", width: 480, height: 240, sized: true }],
    });
  });

  it("marks pictures without a size in the link as unsized", () => {
    const [paragraph] = walk(`<p><img alt="" src="app://local/a.png"></p>`);
    expect(paragraph).toMatchObject({ content: [{ kind: "image", sized: false }] });
  });
});

describe("localizeSelfLinks", () => {
  const targets = (html: string, isThisNote = (path: string) => ["Plan", "Folder/Plan", "Plan.md", "My plan.md"].includes(path)) => {
    const root = document.createElement("div");
    root.innerHTML = html;
    localizeSelfLinks(root, isThisNote);
    return Array.from(root.querySelectorAll("a"), (a) => [a.getAttribute("data-href"), a.getAttribute("href")]);
  };

  it("turns links that name this note into links to its headings", () => {
    expect(
      targets(`
        <a class="internal-link" data-href="Plan#Steps" href="Plan#Steps">a</a>
        <a class="internal-link" data-href="Folder/Plan#Steps#Details" href="Folder/Plan#Steps#Details">b</a>
        <a class="internal-link" data-href="Plan#^a1b2c3" href="Plan#^a1b2c3">c</a>
      `),
    ).toEqual([
      ["#Steps", "#Steps"],
      ["#Steps#Details", "#Steps#Details"],
      ["#^a1b2c3", "#^a1b2c3"],
    ]);
  });

  it("decodes Markdown links that spell out the file and encode their spaces", () => {
    expect(targets(`<a class="internal-link" data-href="My%20plan.md#Next%20steps" href="My%20plan.md#Next%20steps">a</a>`)).toEqual([
      ["#Next steps", "#Next steps"],
    ]);
    expect(targets(`<a class="internal-link" data-href="Plan#100% done" href="Plan#100% done">a</a>`)).toEqual([["#100% done", "#100% done"]]);
  });

  it("leaves links to other notes, to the note as a whole and external links as they are", () => {
    const html = `
      <a class="internal-link" data-href="Other#Steps" href="Other#Steps">a</a>
      <a class="internal-link" data-href="Plan" href="Plan">b</a>
      <a class="internal-link" data-href="Plan#" href="Plan#">c</a>
      <a class="internal-link" data-href="#Steps" href="#Steps">d</a>
      <a class="external-link" href="https://example.com/Plan#Steps">e</a>`;
    expect(targets(html)).toEqual([
      ["Other#Steps", "Other#Steps"],
      ["Plan", "Plan"],
      ["Plan#", "Plan#"],
      ["#Steps", "#Steps"],
      [null, "https://example.com/Plan#Steps"],
    ]);
  });

  it("makes a link that names this note navigate like a link written without the name", () => {
    const root = document.createElement("div");
    root.innerHTML = `<p><a class="internal-link" data-href="Plan#Steps" href="Plan#Steps">Steps</a></p>`;
    localizeSelfLinks(root, (path) => path === "Plan");
    expect(walkBlocks(root)).toEqual([
      { kind: "paragraph", content: [{ kind: "text", text: "Steps", marks: { internalLink: true, href: "#Steps" } }] },
    ]);
  });
});


describe("Drawio diagrams", () => {
  /**
   * Walks a paragraph holding `html`. Obsidian builds embeds with the DOM, so a <div> may sit in a
   * <p>, which parsing "<p><div>" would split; the paragraph's content is parsed on its own.
   */
  function walkParagraph(html: string) {
    const root = document.createElement("div");
    const paragraph = root.appendChild(document.createElement("p"));
    paragraph.innerHTML = html;
    return walkBlocks(root);
  }

  // What the Drawio plugin leaves in reading view: draw.io's SVG, with its labels as HTML inside
  // <foreignObject> and its colors as light-dark() pairs, followed by the plugin's page switcher.
  // The label's div leaves out the xmlns attribute it has in Obsidian, since jsdom would write it
  // twice when serializing; Chromium writes it once.
  const drawn = (attributes: string) => `
    <span class="internal-embed drawio-embed" ${attributes} tabindex="-1" contenteditable="false">
      <div class="drawio-preview"><svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 906 338" width="906" height="338" style="display: block; background-image: none;">
        <g><rect x="32" y="20" width="910" height="20" fill="none"/><foreignObject width="100%" height="100%"><div style="color: light-dark(#212936, #c4cbd6)">Host &amp; gateway</div></foreignObject></g>
      </svg></div>
      <div class="drawio-page-control"><button>‹</button><span>1 / 2</span><button>›</button></div>
    </span>`;

  /** The source of the first picture in a paragraph. */
  function imageSrc(block: Block | undefined): string {
    const image = block?.kind === "paragraph" ? block.content[0] : undefined;
    return image?.kind === "image" ? image.src : "";
  }

  function svgOf(src: string): Document {
    expect(src).toMatch(/^data:image\/svg\+xml;base64,/);
    const text = new TextDecoder().decode(Uint8Array.from(atob(src.slice(src.indexOf(",") + 1)), (char) => char.charCodeAt(0)));
    return new DOMParser().parseFromString(text, "image/svg+xml");
  }

  it("takes a drawn embed as one picture of its SVG, named after its file", () => {
    const [block] = walkParagraph(drawn(`src="diagrams/ZV-06 How a host learns.drawio#Page-2"`));
    expect(block).toMatchObject({
      kind: "paragraph",
      content: [{ kind: "image", alt: "ZV-06 How a host learns", width: 679.5, height: 253.5, sized: false }],
    });
    const svg = svgOf(imageSrc(block)).documentElement;
    expect(svg.getAttribute("width")).toBe("906");
    expect(svg.getAttribute("viewBox")).toBe("-4 -4 906 338");
    expect(svg.getAttribute("style")).toBe("display: block; background-image: none; color-scheme: light");
    expect(svg.getElementsByTagName("foreignObject")[0]?.textContent).toBe("Host & gateway");
  });

  it("uses the embed's alt text and keeps a size set in the note", () => {
    const [block] = walkParagraph(drawn(`src="flow.drawio" alt="Request flow" width="400"`));
    expect(block).toMatchObject({ content: [{ kind: "image", alt: "Request flow", sized: true }] });
  });

  it("takes a drawio code block as a paragraph with its picture", () => {
    const blocks = walk(`<div class="block-language-drawio"><div class="drawio-codeblock"><div class="drawio-preview">
      <svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="10" height="10"/></svg></div></div></div>`);
    expect(blocks).toMatchObject([{ kind: "paragraph", content: [{ kind: "image", alt: "Diagram", width: 150, height: 75 }] }]);
    expect(svgOf(imageSrc(blocks[0])).documentElement.getAttribute("viewBox")).toBe("0 0 200 100");
  });

  it("leaves a picture without a source where nothing drew the diagram", () => {
    expect(walkParagraph(`<span class="internal-embed file-embed mod-generic" src="flow.drawio"><div class="file-embed-title">flow.drawio</div></span>`)).toEqual([
      { kind: "paragraph", content: [{ kind: "image", src: "", alt: "flow", width: 0, height: 0, sized: false }] },
    ]);
    expect(walk(`<div class="drawio-codeblock"><div class="drawio-preview"><div class="drawio-error">drawio render timed out</div></div></div>`)).toEqual([
      { kind: "paragraph", content: [{ kind: "image", src: "", alt: "Diagram", width: 0, height: 0, sized: false }] },
    ]);
  });

  it("leaves pictures drawn by draw.io as SVG or PNG files to the picture path", () => {
    const blocks = walk(`<p><span class="internal-embed image-embed drawio-dualformat-embed" src="flow.drawio.svg"><img src="app://x/vault/flow.drawio.svg" width="300"></span></p>`);
    expect(blocks).toMatchObject([{ kind: "paragraph", content: [{ kind: "image", src: "app://x/vault/flow.drawio.svg" }] }]);
  });
});
