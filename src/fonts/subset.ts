// Cuts a TrueType font down to the glyphs a document uses, so a PDF embeds a few kilobytes of font
// instead of the whole file. Glyphs are renumbered compactly, composite glyphs bring the glyphs they
// are built from, and the result keeps only the tables a PDF reader needs to draw the glyphs.

import type { SfntFont } from "./sfnt";
import { concat, copyOf, writeSfnt } from "./sfnt-writer";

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

  return { bytes: writeSfnt(tables, 0x00010000), glyphMap };
}
