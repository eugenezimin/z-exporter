// Builds small but valid TrueType fonts for tests, so font code can be tested without depending on
// the fonts installed on a machine.

export interface TestGlyph {
  advance: number;
  /** A square outline at this x offset and size, or components for a composite glyph. */
  square?: { x: number; size: number };
  components?: number[];
}

export interface TestFontOptions {
  glyphs: TestGlyph[];
  /** Code point → glyph id. */
  cmap: Map<number, number>;
  cmapFormat?: 4 | 12;
  /** Glyphs after this many share the last advance, as fonts often do. */
  numberOfHMetrics?: number;
  family?: string;
  subfamily?: string;
  postscriptName?: string;
  weight?: number;
  /** OS/2 fsSelection bits, such as 0x01 for italic and 0x20 for bold. */
  fsSelection?: number;
  fsType?: number;
  unitsPerEm?: number;
  /** Extra tables copied verbatim, such as fpgm or cvt. */
  extraTables?: Record<string, Uint8Array>;
}

class Writer {
  private bytes: number[] = [];
  u8(value: number) { this.bytes.push(value & 0xff); return this; }
  u16(value: number) { return this.u8(value >> 8).u8(value); }
  i16(value: number) { return this.u16(value < 0 ? value + 0x10000 : value); }
  u32(value: number) { return this.u16(Math.floor(value / 0x10000)).u16(value & 0xffff); }
  tag(value: string) { for (const char of value) this.u8(char.charCodeAt(0)); return this; }
  raw(values: Uint8Array | number[]) { for (const value of values) this.u8(value); return this; }
  pad(multiple: number) { while (this.bytes.length % multiple) this.u8(0); return this; }
  get length() { return this.bytes.length; }
  done() { return Uint8Array.from(this.bytes); }
}

function glyphData(glyph: TestGlyph): Uint8Array {
  const w = new Writer();
  if (glyph.components) {
    w.i16(-1).i16(0).i16(0).i16(100).i16(100);
    glyph.components.forEach((component, index) => {
      const more = index < glyph.components!.length - 1 ? 0x0020 : 0;
      w.u16(0x0001 | 0x0002 | more).u16(component).i16(index * 10).i16(0);
    });
    return w.pad(2).done();
  }
  if (!glyph.square) return new Uint8Array();
  const { x, size } = glyph.square;
  w.i16(1).i16(x).i16(0).i16(x + size).i16(size);
  w.u16(3).u16(0);
  for (let point = 0; point < 4; point += 1) w.u8(0x01);
  const xs = [x, x + size, x + size, x];
  const ys = [0, 0, size, size];
  xs.forEach((value, index) => w.i16(value - (index ? xs[index - 1]! : 0)));
  ys.forEach((value, index) => w.i16(value - (index ? ys[index - 1]! : 0)));
  return w.pad(2).done();
}

function cmapTable(cmap: Map<number, number>, format: 4 | 12): Uint8Array {
  const entries = [...cmap].sort((a, b) => a[0] - b[0]);
  const w = new Writer().u16(0).u16(1).u16(3).u16(format === 12 ? 10 : 1).u32(12);
  if (format === 12) {
    w.u16(12).u16(0).u32(16 + entries.length * 12).u32(0).u32(entries.length);
    for (const [code, glyph] of entries) w.u32(code).u32(code).u32(glyph);
    return w.done();
  }
  // One segment per code point keeps the builder simple, plus the required final 0xFFFF segment.
  const segments = [...entries.map(([code, glyph]) => ({ code, delta: (glyph - code + 0x10000) % 0x10000 })), { code: 0xffff, delta: 1 }];
  const count = segments.length;
  w.u16(4).u16(16 + count * 8).u16(0).u16(count * 2).u16(0).u16(0).u16(0);
  for (const s of segments) w.u16(s.code);
  w.u16(0);
  for (const s of segments) w.u16(s.code);
  for (const s of segments) w.u16(s.delta);
  for (let index = 0; index < count; index += 1) w.u16(0);
  return w.done();
}

function nameTable(names: [number, string][]): Uint8Array {
  const strings = names.map(([, value]) => Array.from(value).flatMap((char) => [char.charCodeAt(0) >> 8, char.charCodeAt(0) & 0xff]));
  const w = new Writer().u16(0).u16(names.length).u16(6 + names.length * 12);
  let offset = 0;
  names.forEach(([id], index) => {
    w.u16(3).u16(1).u16(0x0409).u16(id).u16(strings[index]!.length).u16(offset);
    offset += strings[index]!.length;
  });
  for (const string of strings) w.raw(string);
  return w.done();
}

function tablesFor(options: TestFontOptions): Map<string, Uint8Array> {
  const { glyphs } = options;
  const unitsPerEm = options.unitsPerEm ?? 1000;
  const numberOfHMetrics = options.numberOfHMetrics ?? glyphs.length;

  const glyf = new Writer();
  const loca = new Writer();
  for (const glyph of glyphs) {
    loca.u32(glyf.length);
    glyf.raw(glyphData(glyph));
  }
  loca.u32(glyf.length);

  const hmtx = new Writer();
  glyphs.forEach((glyph, index) => {
    const lsb = glyph.square?.x ?? 0;
    if (index < numberOfHMetrics) hmtx.u16(glyph.advance).i16(lsb);
    else hmtx.i16(lsb);
  });

  const head = new Writer().u32(0x00010000).u32(0x00010000).u32(0).u32(0x5f0f3cf5).u16(0).u16(unitsPerEm)
    .u32(0).u32(0).u32(0).u32(0).i16(0).i16(-200).i16(1000).i16(800).u16(0).u16(8).i16(2).i16(1).i16(0);
  const hhea = new Writer().u32(0x00010000).i16(800).i16(-200).i16(90).u16(1000).i16(0).i16(0).i16(1000)
    .i16(1).i16(0).i16(0).i16(0).i16(0).i16(0).i16(0).i16(0).u16(numberOfHMetrics);
  const maxp = new Writer().u32(0x00010000).u16(glyphs.length);
  for (let index = 0; index < 13; index += 1) maxp.u16(index === 4 ? 2 : 0);
  const os2 = new Writer().u16(4).i16(500).u16(options.weight ?? 400).u16(5).u16(options.fsType ?? 0);
  for (let index = 0; index < 10; index += 1) os2.i16(0);
  os2.i16(0).raw(new Array(10).fill(0)).u32(0).u32(0).u32(0).u32(0).tag("TEST").u16(options.fsSelection ?? 0x40);
  os2.u16(32).u16(0xffff).i16(750).i16(-250).i16(100).u16(900).u16(300).u32(0).u32(0).i16(480).i16(700).u16(0).u16(32).u16(0);
  const post = new Writer().u32(0x00030000).u32(0).i16(-100).i16(50).u32(0).u32(0).u32(0).u32(0).u32(0);

  const tables = new Map<string, Uint8Array>([
    ["OS/2", os2.done()],
    ["cmap", cmapTable(options.cmap, options.cmapFormat ?? 4)],
    ["glyf", glyf.done()],
    ["head", head.done()],
    ["hhea", hhea.done()],
    ["hmtx", hmtx.done()],
    ["loca", loca.done()],
    ["maxp", maxp.done()],
    ["name", nameTable([[1, options.family ?? "Test Sans"], [2, options.subfamily ?? "Regular"], [6, options.postscriptName ?? "TestSans-Regular"]])],
    ["post", post.done()],
  ]);
  for (const [tag, data] of Object.entries(options.extraTables ?? {})) tables.set(tag, data);
  return tables;
}

/** Writes one face whose table offsets start after `base` bytes, so faces can share a collection. */
function writeFace(tables: Map<string, Uint8Array>, base: number): Uint8Array {
  const tags = [...tables.keys()].sort();
  const w = new Writer().u32(0x00010000).u16(tags.length).u16(0).u16(0).u16(0);
  let offset = base + 12 + tags.length * 16;
  const offsets: number[] = [];
  for (const tag of tags) {
    offsets.push(offset);
    offset += Math.ceil(tables.get(tag)!.length / 4) * 4;
  }
  tags.forEach((tag, index) => w.tag(tag).u32(0).u32(offsets[index]!).u32(tables.get(tag)!.length));
  for (const tag of tags) w.raw(tables.get(tag)!).pad(4);
  return w.done();
}

export function buildFont(options: TestFontOptions): Uint8Array {
  return writeFace(tablesFor(options), 0);
}

/** A font collection holding several faces. */
export function buildCollection(faces: TestFontOptions[]): Uint8Array {
  const header = 12 + faces.length * 4;
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let offset = header;
  for (const face of faces) {
    const bytes = writeFace(tablesFor(face), offset);
    offsets.push(offset);
    parts.push(bytes);
    offset += bytes.length;
  }
  const w = new Writer().tag("ttcf").u32(0x00010000).u32(faces.length);
  for (const at of offsets) w.u32(at);
  for (const part of parts) w.raw(part);
  return w.done();
}

/** A small Latin font: .notdef, space, A, B, a composite "Ä" made of A and a dot, and the dot. */
export function sampleFont(overrides: Partial<TestFontOptions> = {}): Uint8Array {
  return buildFont({
    glyphs: [
      { advance: 500, square: { x: 50, size: 400 } },
      { advance: 250 },
      { advance: 600, square: { x: 20, size: 560 } },
      { advance: 620, square: { x: 40, size: 540 } },
      { advance: 600, components: [2, 5] },
      { advance: 200, square: { x: 60, size: 80 } },
    ],
    cmap: new Map([[0x20, 1], [0x41, 2], [0x42, 3], [0xc4, 4]]),
    ...overrides,
  });
}
