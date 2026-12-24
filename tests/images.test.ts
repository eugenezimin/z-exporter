import { describe, expect, it } from "vitest";
import { bytesFromDataUrl, collectImages, rasterPixels, sniffImageType, vaultPathFromResourceUrl } from "../src/images/images";
import type { Block } from "../src/model/types";

describe("sniffImageType", () => {
  it("recognizes PNG, JPEG, GIF and BMP signatures", () => {
    expect(sniffImageType(Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d))).toBe("png");
    expect(sniffImageType(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0))).toBe("jpg");
    expect(sniffImageType(Uint8Array.of(0x47, 0x49, 0x46, 0x38, 0x39))).toBe("gif");
    expect(sniffImageType(Uint8Array.of(0x42, 0x4d, 0x00))).toBe("bmp");
  });

  it("recognizes SVG after a byte order mark, an XML declaration, comments or a doctype", () => {
    const svg = (text: string) => sniffImageType(new TextEncoder().encode(text));
    expect(svg("<svg xmlns=\"http://www.w3.org/2000/svg\"/>")).toBe("svg");
    expect(svg("\uFEFF  <?xml version=\"1.0\"?>\n<!-- drawn -->\n<!DOCTYPE svg>\n<svg>")).toBe("svg");
    expect(svg("<html><body>not a picture</body></html>")).toBeUndefined();
  });

  it("leaves other formats such as WebP for conversion", () => {
    expect(sniffImageType(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBeUndefined();
  });
});

describe("collectImages", () => {
  const image = (src: string) => ({ kind: "image" as const, src, alt: "", width: 1, height: 1, sized: false });

  it("finds pictures in paragraphs, nested lists and table cells", () => {
    const blocks: Block[] = [
      { kind: "paragraph", content: [image("a")] },
      { kind: "list", ordered: false, start: 1, items: [{ blocks: [{ kind: "paragraph", content: [image("b")] }] }] },
      {
        kind: "table",
        align: [],
        columnWidths: [],
        header: [{ content: [image("c")] }],
        rows: [[{ content: [{ kind: "text", text: "x", marks: {} }, image("d")] }]],
      },
    ];
    expect(collectImages(blocks).map((i) => i.src)).toEqual(["a", "b", "c", "d"]);
  });
});

describe("vaultPathFromResourceUrl", () => {
  const base = "/Users/me/Vault";

  it("strips the app scheme, the cache-busting query and the vault folder", () => {
    expect(vaultPathFromResourceUrl("app://abc123/Users/me/Vault/My%20Projects/diagrams/one.png?1730", base)).toBe(
      "My Projects/diagrams/one.png",
    );
  });

  it("decodes non-ASCII paths", () => {
    const src = `app://abc/Users/me/Vault/${encodeURIComponent("Отчёты")}/a.png`;
    expect(vaultPathFromResourceUrl(src, base)).toBe("Отчёты/a.png");
  });

  it("ignores remote URLs and files outside the vault", () => {
    expect(vaultPathFromResourceUrl("https://example.com/a.png", base)).toBeUndefined();
    expect(vaultPathFromResourceUrl("app://abc/Users/me/Other/a.png", base)).toBeUndefined();
  });
});

describe("bytesFromDataUrl", () => {
  it("decodes base64 payloads", () => {
    expect(Array.from(bytesFromDataUrl("data:image/png;base64,iVBORw==") ?? [])).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });

  it("decodes percent-encoded payloads such as inline SVG", () => {
    const bytes = bytesFromDataUrl("data:image/svg+xml,%3Csvg%2F%3E");
    expect(new TextDecoder().decode(bytes)).toBe("<svg/>");
  });

  it("ignores other URLs", () => {
    expect(bytesFromDataUrl("https://example.com/a.png")).toBeUndefined();
  });
});

describe("rasterPixels", () => {
  it("draws other formats at twice and SVG at four times their size, at least as wide as the text", () => {
    expect(rasterPixels(300, 150, 450, false)).toEqual({ width: 1200, height: 600 });
    expect(rasterPixels(300, 150, 450, true)).toEqual({ width: 2400, height: 1200 });
    expect(rasterPixels(600, 300, 450, true)).toEqual({ width: 3200, height: 1600 });
  });

  it("keeps the longest side within what a canvas can hold", () => {
    expect(rasterPixels(450, 3000, 450, true)).toEqual({ width: 1229, height: 8192 });
  });
});
