// Writes small PNG files for tests, with any color type, bit depth, row filter and interlacing.

import { deflateSync } from "node:zlib";

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let index = 0; index < 4; index += 1) out[4 + index] = type.charCodeAt(index);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

export interface PngOptions {
  width: number;
  height: number;
  colorType: 0 | 2 | 3 | 4 | 6;
  depth?: 1 | 2 | 4 | 8;
  /** Samples per pixel in row order, already at the chosen bit depth. */
  samples: number[];
  palette?: number[];
  transparency?: number[];
  /** Row filter for every row, 0 to 4. */
  filter?: number;
  interlace?: boolean;
}

const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as const;
const ADAM7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]] as const;

function packRow(samples: number[], depth: number): Uint8Array {
  const row = new Uint8Array(Math.ceil((samples.length * depth) / 8));
  samples.forEach((value, index) => {
    const bit = index * depth;
    row[bit >> 3] = row[bit >> 3]! | (value << (8 - depth - (bit & 7)));
  });
  return row;
}

function filterRow(row: Uint8Array, previous: Uint8Array, filter: number, bpp: number): Uint8Array {
  const out = new Uint8Array(row.length + 1);
  out[0] = filter;
  for (let x = 0; x < row.length; x += 1) {
    const left = x >= bpp ? row[x - bpp]! : 0;
    const up = previous[x]!;
    const upLeft = x >= bpp ? previous[x - bpp]! : 0;
    let predicted = 0;
    if (filter === 1) predicted = left;
    else if (filter === 2) predicted = up;
    else if (filter === 3) predicted = (left + up) >> 1;
    else if (filter === 4) {
      const p = left + up - upLeft;
      predicted = Math.abs(p - left) <= Math.abs(p - up) && Math.abs(p - left) <= Math.abs(p - upLeft) ? left : Math.abs(p - up) <= Math.abs(p - upLeft) ? up : upLeft;
    }
    out[x + 1] = (row[x]! - predicted) & 0xff;
  }
  return out;
}

export function buildPng(options: PngOptions): Uint8Array {
  const { width, height, colorType, samples } = options;
  const depth = options.depth ?? 8;
  const channels = CHANNELS[colorType];
  const bpp = Math.max(1, (channels * depth) / 8);
  const pixel = (x: number, y: number) => samples.slice((y * width + x) * channels, (y * width + x + 1) * channels);

  const encodePass = (xs: number[], ys: number[]) => {
    const parts: Uint8Array[] = [];
    let previous: Uint8Array = new Uint8Array(Math.ceil((xs.length * channels * depth) / 8));
    for (const y of ys) {
      const row = packRow(xs.flatMap((x) => pixel(x, y)), depth);
      parts.push(filterRow(row, previous, options.filter ?? 0, bpp));
      previous = row;
    }
    return parts;
  };
  const range = (start: number, end: number, step: number) => Array.from({ length: Math.max(0, Math.ceil((end - start) / step)) }, (_, i) => start + i * step);
  const rows = options.interlace
    ? ADAM7.flatMap(([sx, sy, dx, dy]) => (sx < width && sy < height ? encodePass(range(sx, width, dx), range(sy, height, dy)) : []))
    : encodePass(range(0, width, 1), range(0, height, 1));
  const raw = new Uint8Array(rows.reduce((sum, row) => sum + row.length, 0));
  let at = 0;
  for (const row of rows) {
    raw.set(row, at);
    at += row.length;
  }

  const header = new Uint8Array(13);
  const headerView = new DataView(header.buffer);
  headerView.setUint32(0, width);
  headerView.setUint32(4, height);
  header.set([depth, colorType, 0, 0, options.interlace ? 1 : 0], 8);
  const parts = [Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header)];
  if (options.palette) parts.push(chunk("PLTE", Uint8Array.from(options.palette)));
  if (options.transparency) parts.push(chunk("tRNS", Uint8Array.from(options.transparency)));
  parts.push(chunk("IDAT", new Uint8Array(deflateSync(raw))), chunk("IEND", new Uint8Array()));
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
