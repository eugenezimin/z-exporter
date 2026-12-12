// Reads what layout and embedding need from TrueType and OpenType fonts: metrics, the character
// map, glyph widths, style and naming, and the raw tables the subsetter copies. Works on a whole
// font file in memory, including one face of a font collection.

export interface TableRecord {
  offset: number;
  length: number;
}

export interface FontNames {
  family: string;
  subfamily: string;
  postscriptName: string;
}

export interface SfntFont {
  /** The whole file the face came from; table offsets point into it. */
  bytes: Uint8Array;
  tables: Map<string, TableRecord>;
  /** "truetype" fonts have glyf outlines; "cff" fonts have PostScript outlines. */
  outlines: "truetype" | "cff";
  names: FontNames;
  unitsPerEm: number;
  numGlyphs: number;
  /** Bounding box of all glyphs, in font units. */
  bbox: [number, number, number, number];
  ascender: number;
  descender: number;
  lineGap: number;
  capHeight: number;
  xHeight: number;
  /** usWeightClass, 100 to 900. */
  weight: number;
  italic: boolean;
  bold: boolean;
  /** Italic angle in degrees, negative for a right-leaning slant. */
  italicAngle: number;
  underlinePosition: number;
  underlineThickness: number;
  /** Height of the strikethrough line above the baseline, and its thickness. */
  strikeoutPosition: number;
  strikeoutSize: number;
  fixedPitch: boolean;
  /** OS/2 fsType embedding permissions. */
  fsType: number;
  /** Glyph id for a Unicode code point, or 0 (.notdef) when the font lacks it. */
  glyphFor(codePoint: number): number;
  advance(glyph: number): number;
  leftSideBearing(glyph: number): number;
}

const TTCF = 0x74746366;
const TRUETYPE_VERSIONS = new Set([0x00010000, 0x74727565 /* true */]);
const CFF_VERSION = 0x4f54544f; /* OTTO */

/** Number of faces in a file: the face count of a collection, or 1. */
export function faceCount(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return view.getUint32(0) === TTCF ? view.getUint32(8) : 1;
}

export function parseFont(bytes: Uint8Array, faceIndex = 0): SfntFont {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let start = 0;
  if (view.getUint32(0) === TTCF) {
    const count = view.getUint32(8);
    if (faceIndex >= count) throw new Error(`Font collection has ${count} faces, not ${faceIndex + 1}`);
    start = view.getUint32(12 + faceIndex * 4);
  }
  const version = view.getUint32(start);
  if (!TRUETYPE_VERSIONS.has(version) && version !== CFF_VERSION) throw new Error("Not a TrueType or OpenType font");

  const tables = new Map<string, TableRecord>();
  for (let index = 0, count = view.getUint16(start + 4); index < count; index += 1) {
    const at = start + 12 + index * 16;
    const tag = String.fromCharCode(bytes[at]!, bytes[at + 1]!, bytes[at + 2]!, bytes[at + 3]!);
    tables.set(tag, { offset: view.getUint32(at + 8), length: view.getUint32(at + 12) });
  }
  const table = (tag: string): number => {
    const record = tables.get(tag);
    if (!record) throw new Error(`Font has no ${tag} table`);
    return record.offset;
  };

  const head = table("head");
  const hhea = table("hhea");
  const maxp = table("maxp");
  const hmtx = table("hmtx");
  const unitsPerEm = view.getUint16(head + 18);
  const numGlyphs = view.getUint16(maxp + 4);
  const numberOfHMetrics = view.getUint16(hhea + 34);
  const macStyle = view.getUint16(head + 44);

  const os2 = tables.get("OS/2")?.offset;
  const os2Version = os2 !== undefined ? view.getUint16(os2) : -1;
  const fsSelection = os2 !== undefined ? view.getUint16(os2 + 62) : 0;
  // OS/2 typographic metrics when the font asks for them, otherwise the hhea metrics.
  const useTypo = os2 !== undefined && (fsSelection & 0x80) !== 0;
  const post = tables.get("post")?.offset;

  const cmap = readCmap(view, tables.get("cmap")?.offset);

  return {
    bytes,
    tables,
    outlines: tables.has("CFF ") || tables.has("CFF2") ? "cff" : "truetype",
    names: readNames(view, tables.get("name")),
    unitsPerEm,
    numGlyphs,
    bbox: [view.getInt16(head + 36), view.getInt16(head + 38), view.getInt16(head + 40), view.getInt16(head + 42)],
    ascender: useTypo ? view.getInt16(os2 + 68) : view.getInt16(hhea + 4),
    descender: useTypo ? view.getInt16(os2 + 70) : view.getInt16(hhea + 6),
    lineGap: useTypo ? view.getInt16(os2 + 72) : view.getInt16(hhea + 8),
    capHeight: os2 !== undefined && os2Version >= 2 ? view.getInt16(os2 + 88) : Math.round(unitsPerEm * 0.7),
    xHeight: os2 !== undefined && os2Version >= 2 ? view.getInt16(os2 + 86) : Math.round(unitsPerEm * 0.5),
    weight: os2 !== undefined ? view.getUint16(os2 + 4) : macStyle & 1 ? 700 : 400,
    italic: os2 !== undefined ? (fsSelection & 0x01) !== 0 || (fsSelection & 0x200) !== 0 : (macStyle & 2) !== 0,
    bold: os2 !== undefined ? (fsSelection & 0x20) !== 0 : (macStyle & 1) !== 0,
    italicAngle: post !== undefined ? view.getInt32(post + 4) / 65536 : 0,
    underlinePosition: post !== undefined ? view.getInt16(post + 8) : -Math.round(unitsPerEm * 0.1),
    underlineThickness: post !== undefined ? view.getInt16(post + 10) : Math.round(unitsPerEm * 0.05),
    // Fonts that leave the strikeout fields empty get a line at about half the x-height.
    strikeoutPosition: (os2 !== undefined && view.getInt16(os2 + 28)) || Math.round(unitsPerEm * 0.26),
    strikeoutSize: (os2 !== undefined && view.getInt16(os2 + 26)) || Math.round(unitsPerEm * 0.05),
    fixedPitch: post !== undefined ? view.getUint32(post + 12) !== 0 : false,
    fsType: os2 !== undefined ? view.getUint16(os2 + 8) : 0,
    glyphFor: (codePoint) => cmap.get(codePoint) ?? 0,
    advance: (glyph) => view.getUint16(hmtx + 4 * Math.min(glyph, numberOfHMetrics - 1)),
    leftSideBearing: (glyph) =>
      glyph < numberOfHMetrics
        ? view.getInt16(hmtx + 4 * glyph + 2)
        : view.getInt16(hmtx + 4 * numberOfHMetrics + 2 * (glyph - numberOfHMetrics)),
  };
}

/**
 * The character map as code point → glyph, from the best Unicode subtable: full-repertoire
 * format 12 first, then the Basic Multilingual Plane in format 4.
 */
function readCmap(view: DataView, cmap: number | undefined): Map<number, number> {
  const map = new Map<number, number>();
  if (cmap === undefined) return map;
  const candidates: { rank: number; offset: number }[] = [];
  for (let index = 0, count = view.getUint16(cmap + 2); index < count; index += 1) {
    const at = cmap + 4 + index * 8;
    const platform = view.getUint16(at);
    const encoding = view.getUint16(at + 2);
    const offset = cmap + view.getUint32(at + 4);
    const format = view.getUint16(offset);
    const unicode = platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10));
    if (!unicode || (format !== 4 && format !== 12)) continue;
    candidates.push({ rank: format === 12 ? 0 : 1, offset });
  }
  candidates.sort((a, b) => a.rank - b.rank);
  const best = candidates[0];
  if (!best) return map;

  if (view.getUint16(best.offset) === 12) {
    for (let group = 0, count = view.getUint32(best.offset + 12); group < count; group += 1) {
      const at = best.offset + 16 + group * 12;
      const startCode = view.getUint32(at);
      const endCode = view.getUint32(at + 4);
      const startGlyph = view.getUint32(at + 8);
      for (let code = startCode; code <= endCode; code += 1) map.set(code, startGlyph + code - startCode);
    }
    return map;
  }

  const sub = best.offset;
  const segments = view.getUint16(sub + 6) / 2;
  const ends = sub + 14;
  const starts = ends + segments * 2 + 2;
  const deltas = starts + segments * 2;
  const ranges = deltas + segments * 2;
  for (let segment = 0; segment < segments; segment += 1) {
    const endCode = view.getUint16(ends + segment * 2);
    const startCode = view.getUint16(starts + segment * 2);
    const delta = view.getInt16(deltas + segment * 2);
    const rangeAt = ranges + segment * 2;
    const rangeOffset = view.getUint16(rangeAt);
    for (let code = startCode; code <= endCode && code !== 0xffff; code += 1) {
      let glyph: number;
      if (rangeOffset === 0) {
        glyph = (code + delta) & 0xffff;
      } else {
        const raw = view.getUint16(rangeAt + rangeOffset + (code - startCode) * 2);
        glyph = raw === 0 ? 0 : (raw + delta) & 0xffff;
      }
      if (glyph !== 0) map.set(code, glyph);
    }
  }
  return map;
}

/** Family, subfamily and PostScript names, preferring typographic names and English. */
function readNames(view: DataView, record: TableRecord | undefined): FontNames {
  const found = new Map<number, { rank: number; value: string }>();
  if (record) {
    const count = view.getUint16(record.offset + 2);
    const strings = record.offset + view.getUint16(record.offset + 4);
    for (let index = 0; index < count; index += 1) {
      const at = record.offset + 6 + index * 12;
      const platform = view.getUint16(at);
      const encoding = view.getUint16(at + 2);
      const language = view.getUint16(at + 4);
      const nameId = view.getUint16(at + 6);
      if (![1, 2, 6, 16, 17].includes(nameId)) continue;
      const length = view.getUint16(at + 8);
      const offset = strings + view.getUint16(at + 10);
      const unicode = platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10));
      const macRoman = platform === 1 && encoding === 0;
      if (!unicode && !macRoman) continue;
      const bytes = new Uint8Array(view.buffer, view.byteOffset + offset, length);
      const value = (unicode ? decodeUtf16be(bytes) : String.fromCharCode(...bytes)).trim();
      if (!value) continue;
      const rank = platform === 3 && language === 0x0409 ? 0 : unicode ? 1 : 2;
      const known = found.get(nameId);
      if (!known || rank < known.rank) found.set(nameId, { rank, value });
    }
  }
  const name = (...ids: number[]) => ids.map((id) => found.get(id)?.value).find((value) => value) ?? "";
  return { family: name(16, 1), subfamily: name(17, 2) || "Regular", postscriptName: name(6) };
}

function decodeUtf16be(bytes: Uint8Array): string {
  let text = "";
  for (let index = 0; index + 1 < bytes.length; index += 2) text += String.fromCharCode((bytes[index]! << 8) | bytes[index + 1]!);
  return text;
}
