// Cuts a TrueType font down to the glyphs a document uses, so a PDF embeds a few kilobytes of font
// instead of the whole file. Glyphs are renumbered compactly, composite glyphs bring the glyphs they
// are built from, and the result keeps only the tables a PDF reader needs to draw the glyphs.

import type { SfntFont } from "./sfnt";

export interface FontSubset {
  /** A complete TrueType font holding only the kept glyphs. */
  bytes: Uint8Array;
  /** Original glyph id → glyph id in the subset. Glyph 0 (.notdef) always stays 0. */
  glyphMap: Map<number, number>;
}

/** Tables a PDF reader needs to draw TrueType glyphs; hinting tables are kept when present. */
const KEPT_TABLES = ["head", "hhea", "maxp", "hmtx", "loca", "glyf", "cvt ", "fpgm", "prep"];

// Composite glyph flags.
const ARG_1_AND_2_ARE_WORDS = 0x0001;
const WE_HAVE_A_SCALE = 0x0008;
const MORE_COMPONENTS = 0x0020;
const WE_HAVE_AN_X_AND_Y_SCALE = 0x0040;
const WE_HAVE_A_TWO_BY_TWO = 0x0080;

export function subsetFont(font: SfntFont, glyphs: Iterable<number>): FontSubset {
  if (font.outlines !== "truetype") throw new Error("Only fonts with TrueType outlines can be subset");
  const view = new DataView(font.bytes.buffer, font.bytes.byteOffset, font.bytes.byteLength);
  const record = (tag: string) => {
    const found = font.tables.get(tag);
    if (!found) throw new Error(`Font has no ${tag} table`);
    return found;
  };
  const head = record("head").offset;
  const loca = record("loca").offset;
  const glyf = record("glyf").offset;
  const longLoca = view.getInt16(head + 50) === 1;
  const glyphRange = (glyph: number): [number, number] => {
    const start = longLoca ? view.getUint32(loca + glyph * 4) : view.getUint16(loca + glyph * 2) * 2;
    const end = longLoca ? view.getUint32(loca + glyph * 4 + 4) : view.getUint16(loca + glyph * 2 + 2) * 2;
    return [glyf + start, glyf + end];
  };

  // Walks composite glyphs so every component they reference is kept too.
  const components = (glyph: number): { glyph: number; at: number }[] => {
    const [start, end] = glyphRange(glyph);
    if (end - start < 10 || view.getInt16(start) >= 0) return [];
    const found: { glyph: number; at: number }[] = [];
    let at = start + 10;
    for (;;) {
      const flags = view.getUint16(at);
      found.push({ glyph: view.getUint16(at + 2), at: at + 2 - start });
      at += 4 + (flags & ARG_1_AND_2_ARE_WORDS ? 4 : 2);
      if (flags & WE_HAVE_A_SCALE) at += 2;
      else if (flags & WE_HAVE_AN_X_AND_Y_SCALE) at += 4;
      else if (flags & WE_HAVE_A_TWO_BY_TWO) at += 8;
      if (!(flags & MORE_COMPONENTS)) break;
    }
    return found;
  };

  const keep = new Set<number>([0]);
  const pending = [...glyphs].filter((glyph) => glyph >= 0 && glyph < font.numGlyphs);
  while (pending.length > 0) {
    const glyph = pending.pop()!;
    if (keep.has(glyph)) continue;
    keep.add(glyph);
    for (const component of components(glyph)) if (!keep.has(component.glyph)) pending.push(component.glyph);
  }
  const order = [...keep].sort((a, b) => a - b);
  const glyphMap = new Map(order.map((glyph, index) => [glyph, index]));

  // glyf and loca: copy each kept glyph, renumbering composite components, padded to 4 bytes.
  const glyphParts: Uint8Array[] = [];
  const offsets: number[] = [];
  let glyfLength = 0;
  for (const glyph of order) {
    const [start, end] = glyphRange(glyph);
    const data = copyOf(font.bytes, start, end);
    const dataView = new DataView(data.buffer);
    for (const component of components(glyph)) dataView.setUint16(component.at, glyphMap.get(component.glyph)!);
    offsets.push(glyfLength);
    const padded = new Uint8Array(Math.ceil(data.length / 4) * 4);
    padded.set(data);
    glyphParts.push(padded);
    glyfLength += padded.length;
  }
  offsets.push(glyfLength);
  const newGlyf = concat(glyphParts);
  const newLoca = new Uint8Array(offsets.length * 4);
  const locaView = new DataView(newLoca.buffer);
  offsets.forEach((offset, index) => locaView.setUint32(index * 4, offset));

  // hmtx: every kept glyph gets a full metric record.
  const newHmtx = new Uint8Array(order.length * 4);
  const hmtxView = new DataView(newHmtx.buffer);
  order.forEach((glyph, index) => {
    hmtxView.setUint16(index * 4, font.advance(glyph));
    hmtxView.setInt16(index * 4 + 2, font.leftSideBearing(glyph));
  });

  const copy = (tag: string) => {
    const found = record(tag);
    return copyOf(font.bytes, found.offset, found.offset + found.length);
  };
  const newHead = copy("head");
  new DataView(newHead.buffer).setUint32(8, 0);
  new DataView(newHead.buffer).setInt16(50, 1);
  const newHhea = copy("hhea");
  new DataView(newHhea.buffer).setUint16(34, order.length);
  const newMaxp = copy("maxp");
  new DataView(newMaxp.buffer).setUint16(4, order.length);

  const tables = new Map<string, Uint8Array>([
    ["head", newHead],
    ["hhea", newHhea],
    ["maxp", newMaxp],
    ["hmtx", newHmtx],
    ["loca", newLoca],
    ["glyf", newGlyf],
  ]);
  for (const tag of KEPT_TABLES) if (!tables.has(tag) && font.tables.has(tag)) tables.set(tag, copy(tag));

  const bytes = writeFont(tables);
  // The head table's checksum adjustment makes the whole font sum to a fixed value.
  const headAt = tableOffset(bytes, "head");
  new DataView(bytes.buffer).setUint32(headAt + 8, (0xb1b0afba - checksum(bytes)) >>> 0);
  return { bytes, glyphMap };
}

function writeFont(tables: Map<string, Uint8Array>): Uint8Array {
  const tags = [...tables.keys()].sort();
  const count = tags.length;
  const power = 2 ** Math.floor(Math.log2(count));
  let offset = 12 + count * 16;
  const placed = tags.map((tag) => {
    const data = tables.get(tag)!;
    const at = offset;
    offset += Math.ceil(data.length / 4) * 4;
    return { tag, data, at };
  });
  const bytes = new Uint8Array(offset);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, count);
  view.setUint16(6, power * 16);
  view.setUint16(8, Math.log2(power));
  view.setUint16(10, count * 16 - power * 16);
  placed.forEach(({ tag, data, at }, index) => {
    const entry = 12 + index * 16;
    for (let char = 0; char < 4; char += 1) bytes[entry + char] = tag.charCodeAt(char);
    bytes.set(data, at);
    view.setUint32(entry + 4, checksum(bytes.subarray(at, at + Math.ceil(data.length / 4) * 4)));
    view.setUint32(entry + 8, at);
    view.setUint32(entry + 12, data.length);
  });
  return bytes;
}

function tableOffset(bytes: Uint8Array, tag: string): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let index = 0, count = view.getUint16(4); index < count; index += 1) {
    const entry = 12 + index * 16;
    if (String.fromCharCode(...bytes.subarray(entry, entry + 4)) === tag) return view.getUint32(entry + 8);
  }
  throw new Error(`Font has no ${tag} table`);
}

/** The TrueType table checksum: the sum of the data as big-endian 32-bit words. */
function checksum(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let sum = 0;
  const whole = bytes.length - (bytes.length % 4);
  for (let at = 0; at < whole; at += 4) sum = (sum + view.getUint32(at)) >>> 0;
  if (whole < bytes.length) {
    let last = 0;
    for (let at = whole; at < whole + 4; at += 1) last = (last << 8) | (bytes[at] ?? 0);
    sum = (sum + (last >>> 0)) >>> 0;
  }
  return sum;
}

/** A fresh copy, even when the source is a Node Buffer, whose slice() would share its memory. */
function copyOf(bytes: Uint8Array, start: number, end: number): Uint8Array {
  return new Uint8Array(bytes.subarray(start, end));
}

function concat(parts: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    result.set(part, at);
    at += part.length;
  }
  return result;
}
