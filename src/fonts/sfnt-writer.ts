// Writes a font file from its tables: the table directory with checksums, the tables aligned to
// four bytes, and the checksum adjustment in the head table.

import type { SfntFont } from "./sfnt";

/** Writes tables as one font file. `version` is 0x00010000 for TrueType outlines, "OTTO" for CFF. */
export function writeSfnt(tables: Map<string, Uint8Array>, version: number): Uint8Array {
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
  view.setUint32(0, version);
  view.setUint16(4, count);
  view.setUint16(6, power * 16);
  view.setUint16(8, Math.log2(power));
  view.setUint16(10, count * 16 - power * 16);
  let headAt = -1;
  placed.forEach(({ tag, data, at }, index) => {
    const entry = 12 + index * 16;
    for (let char = 0; char < 4; char += 1) bytes[entry + char] = tag.charCodeAt(char);
    bytes.set(data, at);
    if (tag === "head") {
      // The adjustment is computed over the whole file with this field at zero.
      view.setUint32(at + 8, 0);
      headAt = at;
    }
    view.setUint32(entry + 4, checksum(bytes.subarray(at, at + Math.ceil(data.length / 4) * 4)));
    view.setUint32(entry + 8, at);
    view.setUint32(entry + 12, data.length);
  });
  // The head table's checksum adjustment makes the whole font sum to a fixed value.
  if (headAt >= 0) view.setUint32(headAt + 8, (0xb1b0afba - checksum(bytes)) >>> 0);
  return bytes;
}

/** One face as a standalone font file, which is what a PDF embeds; needed for faces of collections. */
export function extractFace(font: SfntFont): Uint8Array {
  const tables = new Map<string, Uint8Array>();
  for (const [tag, record] of font.tables) tables.set(tag, copyOf(font.bytes, record.offset, record.offset + record.length));
  return writeSfnt(tables, font.outlines === "cff" ? 0x4f54544f : 0x00010000);
}

/** The TrueType table checksum: the sum of the data as big-endian 32-bit words. */
export function checksum(bytes: Uint8Array): number {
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
export function copyOf(bytes: Uint8Array, start: number, end: number): Uint8Array {
  return new Uint8Array(bytes.subarray(start, end));
}

export function concat(parts: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    result.set(part, at);
    at += part.length;
  }
  return result;
}
