// Reads each face's family and style, its fixed-pitch flag and its embedding permissions from
// TrueType and OpenType files, including collections (.ttc/.otc), by reading only the few bytes it
// needs from each file.

/** Reads `length` bytes at `offset`; shorter results mean the file ended. */
export type ReadAt = (offset: number, length: number) => Promise<Uint8Array>;

export interface FontFace {
  family: string;
  /** Style name within the family, such as "Bold Italic". */
  subfamily: string;
  /** Position of the face in a font collection, 0 for single fonts. */
  index: number;
  /** usWeightClass, 100 to 900. */
  weight: number;
  italic: boolean;
  monospace: boolean;
  /** OS/2 fsType embedding permissions. */
  fsType: number;
}

const TAG_TTCF = 0x74746366;
const SFNT_VERSIONS = new Set([0x00010000, 0x4f54544f /* OTTO */, 0x74727565 /* true */]);
/** Typographic names first, because family (ID 1) splits weights into separate families. */
const FAMILY_NAME_IDS = [16, 1];
const SUBFAMILY_NAME_IDS = [17, 2];
const ITALIC_NAME = /italic|oblique/i;
const ENGLISH_US = 0x0409;

async function view(read: ReadAt, offset: number, length: number): Promise<DataView> {
  const bytes = await read(offset, length);
  if (bytes.length < length) throw new Error("Unexpected end of font file");
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

export async function readFontFaces(read: ReadAt): Promise<FontFace[]> {
  const header = await view(read, 0, 12);
  if (header.getUint32(0) === TAG_TTCF) {
    const count = Math.min(header.getUint32(8), 64);
    const offsets = await view(read, 12, count * 4);
    const faces = await Promise.all(
      Array.from({ length: count }, (_, index) =>
        readFace(read, offsets.getUint32(index * 4), index).catch(() => undefined),
      ),
    );
    return faces.filter((face): face is FontFace => face !== undefined);
  }
  return [await readFace(read, 0, 0)];
}

async function readFace(read: ReadAt, offset: number, index: number): Promise<FontFace> {
  const header = await view(read, offset, 12);
  if (!SFNT_VERSIONS.has(header.getUint32(0))) throw new Error("Not a TrueType or OpenType font");
  const tableCount = header.getUint16(4);
  const records = await view(read, offset + 12, tableCount * 16);
  const tables = new Map<string, { offset: number; length: number }>();
  for (let index = 0; index < tableCount; index += 1) {
    const at = index * 16;
    const tag = String.fromCharCode(
      records.getUint8(at),
      records.getUint8(at + 1),
      records.getUint8(at + 2),
      records.getUint8(at + 3),
    );
    tables.set(tag, { offset: records.getUint32(at + 8), length: records.getUint32(at + 12) });
  }

  const name = tables.get("name");
  if (!name) throw new Error("Font has no name table");
  const family = await readName(read, name.offset, name.length, FAMILY_NAME_IDS);
  if (!family) throw new Error("Font has no family name");
  const subfamily = (await readName(read, name.offset, name.length, SUBFAMILY_NAME_IDS)) ?? "Regular";

  const post = tables.get("post");
  const monospace = post && post.length >= 16 ? (await view(read, post.offset + 12, 4)).getUint32(0) !== 0 : false;

  // OS/2 holds the weight, the style bits and the embedding permissions; without it, the style
  // name is the best guide.
  const os2 = tables.get("OS/2");
  if (os2 && os2.length >= 64) {
    const table = await view(read, os2.offset, 64);
    const fsSelection = table.getUint16(62);
    return {
      family,
      subfamily,
      index,
      weight: table.getUint16(4),
      // Some fonts forget the italic bit on italic faces, so the style name counts too.
      italic: (fsSelection & 0x01) !== 0 || (fsSelection & 0x200) !== 0 || ITALIC_NAME.test(subfamily),
      monospace,
      fsType: table.getUint16(8),
    };
  }
  const style = subfamily.toLowerCase();
  return {
    family,
    subfamily,
    index,
    weight: /bold|black|heavy/.test(style) ? 700 : 400,
    italic: ITALIC_NAME.test(style),
    monospace,
    fsType: 0,
  };
}

async function readName(read: ReadAt, offset: number, length: number, ids: number[]): Promise<string | undefined> {
  const table = await view(read, offset, length);
  const count = table.getUint16(2);
  const stringsAt = table.getUint16(4);

  // Ranks each record: preferred name ID first, then Windows/Unicode English, then anything decodable.
  let best: { rank: number; value: string } | undefined;
  for (let index = 0; index < count; index += 1) {
    const at = 6 + index * 12;
    if (at + 12 > length) break;
    const platform = table.getUint16(at);
    const encoding = table.getUint16(at + 2);
    const language = table.getUint16(at + 4);
    const nameId = table.getUint16(at + 6);
    const size = table.getUint16(at + 8);
    const start = stringsAt + table.getUint16(at + 10);
    const idRank = ids.indexOf(nameId);
    if (idRank < 0 || start + size > length) continue;

    const bytes = new Uint8Array(table.buffer, table.byteOffset + start, size);
    const unicode = platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10));
    const macRoman = platform === 1 && encoding === 0;
    if (!unicode && !macRoman) continue;
    const value = (unicode ? decodeUtf16be(bytes) : new TextDecoder("latin1").decode(bytes)).trim();
    if (!value) continue;

    const languageRank = platform === 3 && language === ENGLISH_US ? 0 : unicode ? 1 : 2;
    const rank = idRank * 10 + languageRank;
    if (!best || rank < best.rank) best = { rank, value };
  }
  return best?.value;
}

function decodeUtf16be(bytes: Uint8Array): string {
  let text = "";
  for (let index = 0; index + 1 < bytes.length; index += 2) {
    text += String.fromCharCode((bytes[index]! << 8) | bytes[index + 1]!);
  }
  return text;
}
