// Embeds a font in a PDF as a composite (Type 0) font. Text is encoded as two-byte character ids
// equal to the font's own glyph ids, so content can be written before the font is subset; at the
// end the font is cut down to the glyphs used and a map points each id at its glyph in the subset.

import { embeddingRights } from "../fonts/permissions";
import type { SfntFont } from "../fonts/sfnt";
import { extractFace } from "../fonts/sfnt-writer";
import { subsetFont } from "../fonts/subset";
import { name, PdfDocument, PdfRef, text, type PdfValue } from "./objects";

/** Entries per block in a ToUnicode map, the limit the PDF specification sets. */
const CMAP_BLOCK = 100;

export class PdfFont {
  /** Glyph id → the text it stands for, for copying and searching. */
  private readonly used = new Map<number, string>();

  constructor(readonly font: SfntFont) {
    if (!embeddingRights(font.fsType).embed) {
      throw new Error(`The license of ${font.names.family} does not allow embedding it`);
    }
  }

  /** The hexadecimal string that draws `text`, for the Tj operator, recording the glyphs it uses. */
  encode(value: string): string {
    let hex = "";
    for (const char of value) {
      const glyph = this.font.glyphFor(char.codePointAt(0)!);
      if (!this.used.has(glyph)) this.used.set(glyph, char);
      hex += glyph.toString(16).padStart(4, "0");
    }
    return `<${hex}>`;
  }

  /** Writes the font's objects and returns the Type 0 font to use in page resources. */
  embed(doc: PdfDocument): PdfRef {
    const { font } = this;
    const scale = 1000 / font.unitsPerEm;
    const glyphs = [...this.used.keys()].sort((a, b) => a - b);
    const subset = embeddingRights(font.fsType).subset && font.outlines === "truetype";
    const baseFont = subset ? `${subsetTag(glyphs)}+${postscriptName(font)}` : postscriptName(font);

    let fontFile: PdfRef;
    let cidToGid: PdfValue | undefined;
    if (font.outlines === "cff") {
      // Fonts with PostScript outlines go in whole for now, as an OpenType font program.
      fontFile = doc.addStream(extractFace(font), { Subtype: name("OpenType") });
    } else if (subset) {
      const { bytes, glyphMap } = subsetFont(font, glyphs);
      fontFile = doc.addStream(bytes, { Length1: bytes.length });
      cidToGid = doc.addStream(cidToGidMap(glyphMap));
    } else {
      const bytes = extractFace(font);
      fontFile = doc.addStream(bytes, { Length1: bytes.length });
      cidToGid = name("Identity");
    }

    const descriptor = doc.add({
      Type: name("FontDescriptor"),
      FontName: name(baseFont),
      Flags: (font.fixedPitch ? 1 : 0) | 4 | (font.italic ? 64 : 0),
      FontBBox: font.bbox.map((value) => Math.round(value * scale)),
      ItalicAngle: font.italicAngle,
      Ascent: Math.round(font.ascender * scale),
      Descent: Math.round(font.descender * scale),
      CapHeight: Math.round(font.capHeight * scale),
      XHeight: Math.round(font.xHeight * scale),
      // PDF wants a stem width; this common estimate from the weight is what readers expect.
      StemV: Math.round(10 + (220 * Math.max(font.weight - 50, 0)) / 900),
      [font.outlines === "cff" ? "FontFile3" : "FontFile2"]: fontFile,
    });

    const cidFont = doc.add({
      Type: name("Font"),
      Subtype: name(font.outlines === "cff" ? "CIDFontType0" : "CIDFontType2"),
      BaseFont: name(baseFont),
      CIDSystemInfo: { Registry: text("Adobe"), Ordering: text("Identity"), Supplement: 0 },
      FontDescriptor: descriptor,
      DW: Math.round(font.advance(0) * scale),
      W: widths(glyphs, (glyph) => Math.round(font.advance(glyph) * scale)),
      CIDToGIDMap: cidToGid,
    });

    return doc.add({
      Type: name("Font"),
      Subtype: name("Type0"),
      BaseFont: name(baseFont),
      Encoding: name("Identity-H"),
      DescendantFonts: [cidFont],
      ToUnicode: doc.addStream(toUnicodeMap(this.used)),
    });
  }
}

function postscriptName(font: SfntFont): string {
  const raw = font.names.postscriptName || `${font.names.family}-${font.names.subfamily}`;
  return raw.replace(/[^!-~]|[()<>[\]{}/%#]/g, "");
}

/** Six capital letters naming a subset, derived from the glyphs it holds, as PDF asks. */
export function subsetTag(glyphs: readonly number[]): string {
  let hash = 2166136261;
  for (const glyph of glyphs) hash = Math.imul(hash ^ glyph, 16777619) >>> 0;
  let tag = "";
  for (let index = 0; index < 6; index += 1) {
    tag += String.fromCharCode(65 + (hash % 26));
    hash = Math.floor(hash / 26) + index * 7919;
  }
  return tag;
}

/** Widths grouped into runs of consecutive ids: [first [w1 w2 …] first [w …] …]. */
export function widths(glyphs: readonly number[], width: (glyph: number) => number): PdfValue[] {
  const result: PdfValue[] = [];
  let run: number[] = [];
  let start = -1;
  glyphs.forEach((glyph, index) => {
    if (index > 0 && glyph === glyphs[index - 1]! + 1) {
      run.push(width(glyph));
    } else {
      if (run.length > 0) result.push(start, run);
      start = glyph;
      run = [width(glyph)];
    }
  });
  if (run.length > 0) result.push(start, run);
  return result;
}

/** Two bytes per character id, giving the glyph id in the subset (0 for ids not in use). */
export function cidToGidMap(glyphMap: ReadonlyMap<number, number>): Uint8Array {
  const highest = Math.max(0, ...glyphMap.keys());
  const map = new Uint8Array((highest + 1) * 2);
  for (const [cid, gid] of glyphMap) {
    map[cid * 2] = gid >> 8;
    map[cid * 2 + 1] = gid & 0xff;
  }
  return map;
}

/** The ToUnicode CMap that lets readers copy and search the text. */
export function toUnicodeMap(used: ReadonlyMap<number, string>): string {
  const hex4 = (value: number) => value.toString(16).padStart(4, "0");
  const utf16 = (value: string) =>
    Array.from({ length: value.length }, (_, index) => hex4(value.charCodeAt(index))).join("");
  const entries = [...used].sort((a, b) => a[0] - b[0]).map(([glyph, value]) => `<${hex4(glyph)}> <${utf16(value)}>`);
  const blocks: string[] = [];
  for (let index = 0; index < entries.length; index += CMAP_BLOCK) {
    const block = entries.slice(index, index + CMAP_BLOCK);
    blocks.push(`${block.length} beginbfchar\n${block.join("\n")}\nendbfchar`);
  }
  return [
    "/CIDInit /ProcSet findresource begin",
    "12 dict begin",
    "begincmap",
    "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def",
    "/CMapName /Adobe-Identity-UCS def",
    "/CMapType 2 def",
    "1 begincodespacerange",
    "<0000> <FFFF>",
    "endcodespacerange",
    ...blocks,
    "endcmap",
    "CMapName currentdict /CMap defineresource pop",
    "end",
    "end",
  ].join("\n");
}
