// Puts pictures into a PDF. JPEG data goes in unchanged; PNG files are decoded to raw pixels,
// because PDF cannot hold PNG files as they are, with any transparency as a separate soft mask.

import { inflateSync } from "node:zlib";
import type { ImageData } from "../model/types";
import { name, type PdfDocument, type PdfRef } from "./objects";

export interface DecodedPng {
  width: number;
  height: number;
  /** 1 for gray, 3 for RGB. */
  colors: 1 | 3;
  /** Eight bits per component, rows packed without filter bytes. */
  pixels: Uint8Array;
  /** One byte of opacity per pixel, when the picture has any transparency. */
  alpha?: Uint8Array;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** Adam7 interlacing passes: starting column and row, then column and row steps. */
const ADAM7 = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
];

export function decodePng(bytes: Uint8Array): DecodedPng {
  if (!PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) throw new Error("Not a PNG file");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width = 0;
  let height = 0;
  let depth = 0;
  let colorType = 0;
  let interlaced = false;
  let palette: Uint8Array | undefined;
  let transparency: Uint8Array | undefined;
  const data: Uint8Array[] = [];
  for (let at = 8; at + 8 <= bytes.length; ) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const chunk = bytes.subarray(at + 8, at + 8 + length);
    if (type === "IHDR") {
      width = view.getUint32(at + 8);
      height = view.getUint32(at + 12);
      depth = chunk[8]!;
      colorType = chunk[9]!;
      interlaced = chunk[12] === 1;
    } else if (type === "PLTE") palette = chunk;
    else if (type === "tRNS") transparency = chunk;
    else if (type === "IDAT") data.push(chunk);
    else if (type === "IEND") break;
    at += 12 + length;
  }

  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`Unsupported PNG color type ${colorType}`);
  const bitsPerPixel = channels * depth;
  const bytesPerPixel = Math.max(1, bitsPerPixel / 8);
  const inflated = inflateSync(concat(data));

  // Undoes the row filters for one image (or one interlacing pass) of the given size.
  let offset = 0;
  const unfilter = (passWidth: number, passHeight: number): Uint8Array[] => {
    const rowLength = Math.ceil((passWidth * bitsPerPixel) / 8);
    const rows: Uint8Array[] = [];
    let previous = new Uint8Array(rowLength);
    for (let y = 0; y < passHeight; y += 1) {
      const filter = inflated[offset]!;
      const row = new Uint8Array(inflated.subarray(offset + 1, offset + 1 + rowLength));
      offset += 1 + rowLength;
      for (let x = 0; x < rowLength; x += 1) {
        const left = x >= bytesPerPixel ? row[x - bytesPerPixel]! : 0;
        const up = previous[x]!;
        const upLeft = x >= bytesPerPixel ? previous[x - bytesPerPixel]! : 0;
        let predicted = 0;
        if (filter === 1) predicted = left;
        else if (filter === 2) predicted = up;
        else if (filter === 3) predicted = (left + up) >> 1;
        else if (filter === 4) {
          const estimate = left + up - upLeft;
          const toLeft = Math.abs(estimate - left);
          const toUp = Math.abs(estimate - up);
          const toUpLeft = Math.abs(estimate - upLeft);
          predicted = toLeft <= toUp && toLeft <= toUpLeft ? left : toUp <= toUpLeft ? up : upLeft;
        }
        row[x] = (row[x]! + predicted) & 0xff;
      }
      rows.push(row);
      previous = row;
    }
    return rows;
  };

  // Reads sample `index` of a row at the PNG's bit depth, scaled to eight bits.
  const sample = (row: Uint8Array, index: number): number => {
    if (depth === 8) return row[index]!;
    if (depth === 16) return row[index * 2]!;
    const perByte = 8 / depth;
    const value = (row[Math.floor(index / perByte)]! >> ((perByte - 1 - (index % perByte)) * depth)) & ((1 << depth) - 1);
    return colorType === 3 ? value : Math.round((value * 255) / ((1 << depth) - 1));
  };

  const rgba = new Uint8Array(width * height * 4);
  const writePixel = (row: Uint8Array, column: number, x: number, y: number) => {
    const target = (y * width + x) * 4;
    const first = sample(row, column * channels);
    if (colorType === 3) {
      rgba.set(palette!.subarray(first * 3, first * 3 + 3), target);
      rgba[target + 3] = transparency && first < transparency.length ? transparency[first]! : 255;
      return;
    }
    if (colorType === 0 || colorType === 4) {
      rgba.fill(first, target, target + 3);
      rgba[target + 3] = colorType === 4 ? sample(row, column * channels + 1) : 255;
    } else {
      rgba[target] = first;
      rgba[target + 1] = sample(row, column * channels + 1);
      rgba[target + 2] = sample(row, column * channels + 2);
      rgba[target + 3] = colorType === 6 ? sample(row, column * channels + 3) : 255;
    }
  };

  if (interlaced) {
    for (const [startX, startY, stepX, stepY] of ADAM7) {
      const passWidth = Math.ceil((width - startX!) / stepX!);
      const passHeight = Math.ceil((height - startY!) / stepY!);
      if (passWidth <= 0 || passHeight <= 0) continue;
      unfilter(passWidth, passHeight).forEach((row, passY) => {
        for (let passX = 0; passX < passWidth; passX += 1) writePixel(row, passX, startX! + passX * stepX!, startY! + passY * stepY!);
      });
    }
  } else {
    unfilter(width, height).forEach((row, y) => {
      for (let x = 0; x < width; x += 1) writePixel(row, x, x, y);
    });
  }

  const gray = colorType === 0 || colorType === 4;
  const colors = gray ? 1 : 3;
  const pixels = new Uint8Array(width * height * colors);
  const alpha = new Uint8Array(width * height);
  let opaque = true;
  for (let index = 0; index < width * height; index += 1) {
    if (gray) pixels[index] = rgba[index * 4]!;
    else pixels.set(rgba.subarray(index * 4, index * 4 + 3), index * 3);
    alpha[index] = rgba[index * 4 + 3]!;
    if (alpha[index] !== 255) opaque = false;
  }
  return { width, height, colors, pixels, alpha: opaque ? undefined : alpha };
}

/** Width, height and color components from a JPEG's frame header. */
export function jpegInfo(bytes: Uint8Array): { width: number; height: number; components: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(0) !== 0xffd8) throw new Error("Not a JPEG file");
  for (let at = 2; at + 4 <= bytes.length; ) {
    const marker = view.getUint16(at);
    const length = view.getUint16(at + 2);
    // Any start-of-frame marker except DHT (C4), JPG (C8) and DAC (CC).
    if (marker >= 0xffc0 && marker <= 0xffcf && ![0xffc4, 0xffc8, 0xffcc].includes(marker)) {
      return { height: view.getUint16(at + 5), width: view.getUint16(at + 7), components: bytes[at + 9]! };
    }
    at += 2 + length;
  }
  throw new Error("JPEG has no frame header");
}

/** Adds a picture as an image XObject and returns it with its pixel size. */
export function addImage(doc: PdfDocument, data: ImageData): PdfRef {
  if (data.type === "jpg") {
    const { width, height, components } = jpegInfo(data.bytes);
    const colorSpace = components === 1 ? "DeviceGray" : components === 4 ? "DeviceCMYK" : "DeviceRGB";
    return doc.addStream(
      data.bytes,
      { Type: name("XObject"), Subtype: name("Image"), Width: width, Height: height, ColorSpace: name(colorSpace), BitsPerComponent: 8, Filter: name("DCTDecode") },
      false,
    );
  }
  if (data.type !== "png") throw new Error(`Pictures in ${data.type.toUpperCase()} format must be converted to PNG first`);
  const png = decodePng(data.bytes);
  const mask = png.alpha
    ? doc.addStream(png.alpha, { Type: name("XObject"), Subtype: name("Image"), Width: png.width, Height: png.height, ColorSpace: name("DeviceGray"), BitsPerComponent: 8 })
    : undefined;
  return doc.addStream(png.pixels, {
    Type: name("XObject"),
    Subtype: name("Image"),
    Width: png.width,
    Height: png.height,
    ColorSpace: name(png.colors === 1 ? "DeviceGray" : "DeviceRGB"),
    BitsPerComponent: 8,
    SMask: mask,
  });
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
