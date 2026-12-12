import { describe, expect, it } from "vitest";
import { readFontFaces, type ReadAt } from "../src/fonts/font-file";
import { buildCollection, sampleFont } from "./helpers/font-builder";

interface NameRecord {
  platform: number;
  encoding: number;
  language: number;
  nameId: number;
  value: string;
}

function utf16be(text: string): number[] {
  return Array.from(text).flatMap((char) => [char.charCodeAt(0) >> 8, char.charCodeAt(0) & 0xff]);
}

/** Builds a minimal sfnt with a name table and a post table, enough for the reader. */
function buildFont(records: NameRecord[], fixedPitch: boolean, version = 0x00010000): Uint8Array {
  const strings: number[] = [];
  const nameRecords = records.map((record) => {
    const bytes = record.platform === 1 ? Array.from(record.value, (c) => c.charCodeAt(0)) : utf16be(record.value);
    const entry = { ...record, length: bytes.length, offset: strings.length };
    strings.push(...bytes);
    return entry;
  });
  const name = new DataView(new ArrayBuffer(6 + records.length * 12 + strings.length));
  name.setUint16(2, records.length);
  name.setUint16(4, 6 + records.length * 12);
  nameRecords.forEach((record, index) => {
    const at = 6 + index * 12;
    name.setUint16(at, record.platform);
    name.setUint16(at + 2, record.encoding);
    name.setUint16(at + 4, record.language);
    name.setUint16(at + 6, record.nameId);
    name.setUint16(at + 8, record.length);
    name.setUint16(at + 10, record.offset);
  });
  strings.forEach((byte, index) => name.setUint8(6 + records.length * 12 + index, byte));

  const post = new DataView(new ArrayBuffer(32));
  post.setUint32(12, fixedPitch ? 1 : 0);

  const tablesAt = 12 + 2 * 16;
  const font = new DataView(new ArrayBuffer(tablesAt + name.byteLength + post.byteLength));
  font.setUint32(0, version);
  font.setUint16(4, 2);
  const writeRecord = (index: number, tag: string, offset: number, length: number) => {
    const at = 12 + index * 16;
    Array.from(tag).forEach((char, i) => font.setUint8(at + i, char.charCodeAt(0)));
    font.setUint32(at + 8, offset);
    font.setUint32(at + 12, length);
  };
  writeRecord(0, "name", tablesAt, name.byteLength);
  writeRecord(1, "post", tablesAt + name.byteLength, post.byteLength);
  new Uint8Array(font.buffer).set(new Uint8Array(name.buffer), tablesAt);
  new Uint8Array(font.buffer).set(new Uint8Array(post.buffer), tablesAt + name.byteLength);
  return new Uint8Array(font.buffer);
}

const reader = (bytes: Uint8Array): ReadAt => async (offset, length) => bytes.subarray(offset, offset + length);
const windows = (nameId: number, value: string, language = 0x0409) => ({ platform: 3, encoding: 1, language, nameId, value });

describe("readFontFaces", () => {
  it("reads the Windows English family name and the fixed-pitch flag", async () => {
    const font = buildFont([windows(1, "Example Mono")], true);
    expect(await readFontFaces(reader(font))).toMatchObject([{ family: "Example Mono", monospace: true }]);
  });

  it("prefers the typographic family over the per-weight family", async () => {
    const font = buildFont([windows(1, "Example Sans Semibold"), windows(16, "Example Sans")], false);
    expect(await readFontFaces(reader(font))).toMatchObject([{ family: "Example Sans", monospace: false }]);
  });

  it("prefers English over other languages and falls back to Mac Roman names", async () => {
    const localized = buildFont([windows(1, "Шрифт", 0x0419), windows(1, "Font")], false);
    expect((await readFontFaces(reader(localized)))[0]?.family).toBe("Font");
    const mac = buildFont([{ platform: 1, encoding: 0, language: 0, nameId: 1, value: "Georgia" }], false);
    expect((await readFontFaces(reader(mac)))[0]?.family).toBe("Georgia");
  });

  it("reads every face of a font collection", async () => {
    const regular = buildFont([windows(1, "Menlo")], true);
    const other = buildFont([windows(1, "Helvetica Neue")], false);
    const header = new DataView(new ArrayBuffer(20));
    header.setUint32(0, 0x74746366);
    header.setUint32(8, 2);
    // Table offsets inside each face are absolute, so shift them by the face's position.
    const place = (font: Uint8Array, at: number) => {
      const copy = new DataView(font.slice().buffer);
      for (let i = 0; i < copy.getUint16(4); i += 1) copy.setUint32(12 + i * 16 + 8, copy.getUint32(12 + i * 16 + 8) + at);
      return new Uint8Array(copy.buffer);
    };
    header.setUint32(12, 20);
    header.setUint32(16, 20 + regular.length);
    const collection = new Uint8Array(20 + regular.length + other.length);
    collection.set(new Uint8Array(header.buffer), 0);
    collection.set(place(regular, 20), 20);
    collection.set(place(other, 20 + regular.length), 20 + regular.length);
    expect(await readFontFaces(reader(collection))).toMatchObject([
      { family: "Menlo", monospace: true, index: 0 },
      { family: "Helvetica Neue", monospace: false, index: 1 },
    ]);
  });

  it("rejects files that aren't fonts", async () => {
    await expect(readFontFaces(reader(new TextEncoder().encode("not a font at all")))).rejects.toThrow();
  });

  it("reads the style name, weight, italic flag and embedding permissions from OS/2", async () => {
    const font = sampleFont({ family: "Example Sans", subfamily: "Bold Italic", weight: 700, fsSelection: 0x21, fsType: 8 });
    expect(await readFontFaces(reader(font))).toEqual([
      { family: "Example Sans", subfamily: "Bold Italic", index: 0, weight: 700, italic: true, monospace: false, fsType: 8 },
    ]);
  });

  it("guesses the style from the style name when a font has no OS/2 table", async () => {
    const font = buildFont([windows(1, "Old Font"), windows(2, "Bold Italic")], false);
    expect(await readFontFaces(reader(font))).toMatchObject([{ subfamily: "Bold Italic", weight: 700, italic: true }]);
  });

  it("numbers the faces of a collection", async () => {
    const collection = buildCollection([
      { glyphs: [{ advance: 500 }], cmap: new Map(), family: "Pair", subfamily: "Regular" },
      { glyphs: [{ advance: 500 }], cmap: new Map(), family: "Pair", subfamily: "Bold", weight: 700, fsSelection: 0x20 },
    ]);
    expect(await readFontFaces(reader(collection))).toMatchObject([
      { family: "Pair", subfamily: "Regular", index: 0, weight: 400 },
      { family: "Pair", subfamily: "Bold", index: 1, weight: 700 },
    ]);
  });

  it("treats a face named italic as italic even without the italic bit", async () => {
    const font = sampleFont({ subfamily: "Medium Italic", weight: 500, fsSelection: 0x00 });
    expect(await readFontFaces(reader(font))).toMatchObject([{ italic: true, weight: 500 }]);
  });
});
