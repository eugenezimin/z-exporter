import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addImage, decodePng, jpegInfo } from "../src/pdf/images";
import { name, PdfDocument } from "../src/pdf/objects";
import { buildPng } from "./helpers/png-builder";

/** A 3×2 RGB picture whose every sample differs, so mistakes show. */
const rgb = Array.from({ length: 3 * 2 * 3 }, (_, index) => (index * 37) % 256);

describe("decodePng", () => {
  it.each([0, 1, 2, 3, 4])("undoes row filter %i", (filter) => {
    const png = decodePng(buildPng({ width: 3, height: 2, colorType: 2, samples: rgb, filter }));
    expect(png).toMatchObject({ width: 3, height: 2, colors: 3 });
    expect([...png.pixels]).toEqual(rgb);
    expect(png.alpha).toBeUndefined();
  });

  it("splits RGBA into color and a soft mask", () => {
    const png = decodePng(buildPng({ width: 2, height: 1, colorType: 6, samples: [10, 20, 30, 255, 40, 50, 60, 128] }));
    expect([...png.pixels]).toEqual([10, 20, 30, 40, 50, 60]);
    expect([...png.alpha!]).toEqual([255, 128]);
  });

  it("reads gray, gray with alpha, and low bit depths scaled to eight bits", () => {
    expect([...decodePng(buildPng({ width: 2, height: 1, colorType: 0, samples: [0, 200] })).pixels]).toEqual([0, 200]);
    const grayAlpha = decodePng(buildPng({ width: 1, height: 1, colorType: 4, samples: [90, 0] }));
    expect([[...grayAlpha.pixels], [...grayAlpha.alpha!]]).toEqual([[90], [0]]);
    expect([...decodePng(buildPng({ width: 4, height: 1, colorType: 0, depth: 2, samples: [0, 1, 2, 3] })).pixels]).toEqual([0, 85, 170, 255]);
  });

  it("looks palette colors up, including their transparency", () => {
    const png = decodePng(buildPng({ width: 3, height: 1, colorType: 3, depth: 4, samples: [0, 1, 1], palette: [255, 0, 0, 0, 0, 255], transparency: [0] }));
    expect([...png.pixels]).toEqual([255, 0, 0, 0, 0, 255, 0, 0, 255]);
    expect([...png.alpha!]).toEqual([0, 255, 255]);
  });

  it("reassembles interlaced pictures", () => {
    const samples = Array.from({ length: 9 * 9 * 3 }, (_, index) => (index * 11) % 256);
    const png = decodePng(buildPng({ width: 9, height: 9, colorType: 2, samples, interlace: true, filter: 4 }));
    expect([...png.pixels]).toEqual(samples);
  });

  it.skipIf(!existsSync("images/presets.png"))("decodes a real screenshot", () => {
    const png = decodePng(new Uint8Array(readFileSync("images/presets.png")));
    expect([png.width, png.height]).toEqual([2704, 1392]);
  });
});

describe("jpegInfo", () => {
  it("reads the size and components from the frame header", () => {
    // SOI, an APP0 segment of 4 bytes, then a baseline SOF0 for 640×480 with 3 components.
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0, 0, 0xff, 0xc0, 0x00, 0x11, 8, 0x01, 0xe0, 0x02, 0x80, 3]);
    expect(jpegInfo(jpeg)).toEqual({ width: 640, height: 480, components: 3 });
  });
});

describe("addImage", () => {
  const write = (type: "png" | "jpg", bytes: Uint8Array) => {
    const doc = new PdfDocument();
    const ref = addImage(doc, { type, bytes });
    return Buffer.from(doc.toBytes(doc.add({ Type: name("Catalog"), Image: ref }))).toString("latin1");
  };

  it("writes PNG pixels with a soft mask when the picture has transparency", () => {
    const file = write("png", buildPng({ width: 2, height: 1, colorType: 6, samples: [1, 2, 3, 255, 4, 5, 6, 0] }));
    expect(file).toMatch(/\/Subtype \/Image \/Width 2 \/Height 1 \/ColorSpace \/DeviceRGB \/BitsPerComponent 8 \/SMask \d+ 0 R/);
    expect(file).toMatch(/\/ColorSpace \/DeviceGray \/BitsPerComponent 8/);
  });

  it("writes JPEG data unchanged with its own decoder", () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 8, 0x00, 0x10, 0x00, 0x20, 3]);
    const file = write("jpg", jpeg);
    expect(file).toContain("/Width 32 /Height 16 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode");
  });

  it("asks for other formats to be converted first", () => {
    expect(() => write("gif" as "png", new Uint8Array())).toThrow(/converted to PNG/);
  });
});
