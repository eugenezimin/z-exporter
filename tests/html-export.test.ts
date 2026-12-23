// @vitest-environment jsdom
// Checks the page the HTML export actually saves, from Obsidian's rendered link markup through
// the walker and HTML writer, so internal heading links can be followed in a browser.

import { describe, expect, it } from "vitest";
import { writeHtml } from "../src/html/writer";
import type { DocumentModel } from "../src/model/types";
import { PLAIN } from "../src/presets/builtin";
import { walkBlocks } from "../src/walk/walker";

const measure = () => 10;

/** The page writeHtmlPage saves: screen styles for the browser, with or without paper sizing. */
function exportHtml(model: DocumentModel, paged: boolean): string {
  return writeHtml(model, PLAIN, { measureText: measure, imageSizing: "full", screen: true, paged });
}

function modelFromRendered(html: string): DocumentModel {
  const root = document.createElement("div");
  root.innerHTML = html;
  return { title: "Certificates", blocks: walkBlocks(root) };
}

function parseExport(html: string): Document {
  return new DOMParser().parseFromString(html, "text/html");
}

/** The element a browser scrolls to when a same-page link is clicked, or undefined. */
function clickTarget(doc: Document, link: Element): Element | null {
  const href = link.getAttribute("href") ?? "";
  if (!href.startsWith("#")) return null;
  return doc.getElementById(decodeURIComponent(href.slice(1)));
}

describe("HTML export internal links", () => {
  const exported = modelFromRendered(
    [
      '<div class="el-h2"><h2 data-heading="Export existing certificates chain and key in p12 format">Export existing certificates chain and key in p12 format</h2></div>',
      '<div class="el-p"><p>See <a class="internal-link" data-href="#Export existing certificates chain and key in p12 format" href="#Export existing certificates chain and key in p12 format">some text</a>.</p></div>',
    ].join(""),
  );

  it.each([true, false])("makes same-note heading links point at the heading (paged: %s)", (paged) => {
    const doc = parseExport(exportHtml(exported, paged));
    const link = doc.querySelector("a.wx-link")!;
    const heading = doc.querySelector("h2")!;

    expect(link.textContent).toBe("some text");
    expect(link.querySelector(".wx-internal")).toBeNull();
    expect(link.getAttribute("href")).toBe(`#${heading.id}`);
    expect(clickTarget(doc, link)).toBe(heading);
    expect(heading.id).toBe("export-existing-certificates-chain-and-key-in-p12-format");
    // The saved page has the screen styles that make the link look clickable.
    expect(doc.querySelector("style")?.textContent).toMatch(/\.wx-doc a\.wx-link, \.wx-doc \.wx-internal/);
  });

  it("resolves case and punctuation the way Obsidian does, including aliases", () => {
    const model = modelFromRendered(
      [
        '<div class="el-h2"><h2>Plan &amp; Steps: Overview</h2></div>',
        '<div class="el-p"><p><a class="internal-link" data-href="#plan steps overview" href="#plan steps overview">jump</a></p></div>',
      ].join(""),
    );
    const doc = parseExport(exportHtml(model, true));
    const link = doc.querySelector("a.wx-link")!;

    expect(link.textContent).toBe("jump");
    expect(link.getAttribute("href")).toBe("#plan-steps-overview");
    expect(clickTarget(doc, link)?.textContent).toBe("Plan & Steps: Overview");
  });

  it("resolves nested heading paths to the child heading", () => {
    const model = modelFromRendered(
      [
        '<div class="el-p"><p><a class="internal-link" data-href="#Setup#Certificates" href="#Setup#Certificates">certificates</a></p></div>',
        '<div class="el-h2"><h2>Setup</h2></div>',
        '<div class="el-h3"><h3>Certificates</h3></div>',
        '<div class="el-h2"><h2>Usage</h2></div>',
        '<div class="el-h3"><h3>Rotate</h3></div>',
      ].join(""),
    );
    const doc = parseExport(exportHtml(model, true));
    const link = doc.querySelector("a.wx-link")!;
    const target = clickTarget(doc, link);

    expect(target?.tagName).toBe("H3");
    expect(target?.textContent).toBe("Certificates");
  });

  it("gives duplicate headings unique ids and links to the first", () => {
    const model = modelFromRendered(
      [
        '<div class="el-p"><p><a class="internal-link" data-href="#Overview" href="#Overview">overview</a></p></div>',
        '<div class="el-h2"><h2>Overview</h2></div>',
        '<div class="el-h2"><h2>Overview</h2></div>',
      ].join(""),
    );
    const doc = parseExport(exportHtml(model, true));
    const headings = [...doc.querySelectorAll("h2")];
    const link = doc.querySelector("a.wx-link")!;

    expect(headings.map((heading) => heading.id)).toEqual(["overview", "overview-1"]);
    expect(clickTarget(doc, link)).toBe(headings[0]);
  });

  it("keeps missing heading links and links to other notes non-clickable", () => {
    const model = modelFromRendered(
      [
        '<div class="el-h2"><h2>Title</h2></div>',
        '<div class="el-p"><p>',
        '<a class="internal-link" data-href="#Missing" href="#Missing">missing</a> ',
        '<a class="internal-link" data-href="Other note" href="Other note">other note</a> ',
        '<a class="external-link" href="https://example.com">site</a>',
        "</p></div>",
      ].join(""),
    );
    const doc = parseExport(exportHtml(model, true));

    expect([...doc.querySelectorAll("span.wx-internal")].map((span) => span.textContent)).toEqual(["missing", "other note"]);
    expect(clickTarget(doc, doc.querySelector("span.wx-internal")!)).toBeNull();
    const external = doc.querySelector("a.wx-link")!;
    expect(external.textContent).toBe("site");
    expect(external.getAttribute("href")).toBe("https://example.com");
  });

  it("preserves external links with their text and target, and turns obsidian: links into plain text", () => {
    const model = modelFromRendered(
      [
        '<div class="el-p"><p>',
        '<a class="external-link" href="mailto:help@example.com?subject=Help%20me">mail</a> ',
        '<a class="external-link" href="tel:+15551234567">call</a> ',
        '<a class="external-link" href="obsidian://open?vault=Notes&amp;file=Help">vault</a> ',
        '<a class="external-link" href="ftp://ftp.example.com/pub">ftp</a> ',
        '<a class="external-link" href="file:///Users/me/doc.pdf">file</a> ',
        '<a class="external-link" href="https://example.com/a(b)?x=1&amp;y=2#part">web</a>',
        "</p></div>",
      ].join(""),
    );
    const doc = parseExport(exportHtml(model, true));
    const links = [...doc.querySelectorAll("a.wx-link")].map((link) => [link.textContent?.trim(), link.getAttribute("href")]);
    expect(links).toEqual([
      ["mail", "mailto:help@example.com?subject=Help%20me"],
      ["call", "tel:+15551234567"],
      ["ftp", "ftp://ftp.example.com/pub"],
      ["file", "file:///Users/me/doc.pdf"],
      ["web", "https://example.com/a(b)?x=1&y=2#part"],
    ]);
    expect(doc.body.textContent).toContain("vault");
    expect(doc.body.innerHTML).not.toContain("obsidian:");
    expect(doc.querySelector(".wx-internal")).toBeNull();
  });
});
