// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { pageNumberTemplates } from "../src/pdf/print-templates";
import { PLAIN } from "../src/presets/builtin";
import type { PageNumberPosition } from "../src/presets/types";

const numbered = (position: PageNumberPosition, format: string) => ({ ...PLAIN, pageNumbers: { ...PLAIN.pageNumbers, position, format } });
const parse = (html: string) => new DOMParser().parseFromString(html, "text/html").body;

describe("pageNumberTemplates", () => {
  it("leaves Chromium's header and footer off unless the preset places page numbers", () => {
    expect(pageNumberTemplates(PLAIN)).toBeUndefined();
  });

  it("fills Chromium's page and page count elements into the footer, with an empty header", () => {
    const templates = pageNumberTemplates(numbered("bottom-center", "Page {page} of {total}"))!;
    expect(templates.headerTemplate).toBe("<span></span>");
    const box = parse(templates.footerTemplate).firstElementChild as HTMLElement;
    expect(box.innerHTML).toBe('Page <span class="pageNumber"></span> of <span class="totalPages"></span>');
    expect(box.style.position).toBe("fixed");
    expect(box.style.bottom).toBe("0px");
    expect(box.style.height).toBe("72pt");
    expect(box.style.padding).toBe("0px 72pt");
    expect(box.style.justifyContent).toBe("center");
    expect(box.style.fontSize).toBe("9pt");
    expect(box.style.color).toBe("rgb(101, 109, 118)");
  });

  it("pins numbers in the top margin to the paper's top edge, aligned as chosen", () => {
    const templates = pageNumberTemplates(numbered("top-right", "{page}"))!;
    expect(templates.footerTemplate).toBe("<span></span>");
    const box = parse(templates.headerTemplate).firstElementChild as HTMLElement;
    expect(box.style.top).toBe("0px");
    expect(box.style.justifyContent).toBe("flex-end");
  });

  it("escapes the format and the font name so neither can add markup", () => {
    const preset = numbered("bottom-left", '<img src=x onerror="alert(1)"> {page}');
    const templates = pageNumberTemplates({ ...preset, fonts: { ...preset.fonts, body: 'Odd "Font"' } })!;
    const box = parse(templates.footerTemplate).firstElementChild as HTMLElement;
    expect(box.querySelector("img")).toBeNull();
    expect(box.textContent).toBe('<img src=x onerror="alert(1)"> ');
    expect(box.style.fontFamily).toContain("Odd");
  });
});
