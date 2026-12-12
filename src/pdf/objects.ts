// The PDF file format itself: numbered objects made of numbers, names, strings, arrays,
// dictionaries and compressed streams, followed by a cross-reference table of byte offsets and a
// trailer that points at the document catalog.

import { deflateSync } from "node:zlib";

/** A reference to another object, written as "12 0 R". */
export class PdfRef {
  constructor(readonly id: number) {}
}

/** A name such as /Type or /FontFile2. */
export class PdfName {
  constructor(readonly name: string) {}
}

/** A text string, written in PDF's encoding for document text (UTF-16 when needed). */
export class PdfText {
  constructor(readonly text: string) {}
}

/** Bytes written as a hexadecimal string, such as <0041>. */
export class PdfHex {
  constructor(readonly bytes: Uint8Array) {}
}

export type PdfValue =
  | number
  | boolean
  | null
  | PdfRef
  | PdfName
  | PdfText
  | PdfHex
  | PdfValue[]
  | { [key: string]: PdfValue | undefined };

export const name = (value: string): PdfName => new PdfName(value);
export const text = (value: string): PdfText => new PdfText(value);

interface Stream {
  dict: { [key: string]: PdfValue | undefined };
  data: Uint8Array;
}

/** Numbers without exponents and with at most four decimals, which is finer than any device. */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) throw new Error(`Cannot write ${value} in a PDF`);
  if (Number.isInteger(value)) return String(value);
  const fixed = value.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
  return fixed === "-0" ? "0" : fixed;
}

const REGULAR_NAME_CHAR = /^[!-~]$/;
const DELIMITERS = new Set(["(", ")", "<", ">", "[", "]", "{", "}", "/", "%", "#"]);

function formatName(value: string): string {
  let out = "/";
  for (const byte of new TextEncoder().encode(value)) {
    const char = String.fromCharCode(byte);
    out += REGULAR_NAME_CHAR.test(char) && !DELIMITERS.has(char) ? char : `#${byte.toString(16).padStart(2, "0")}`;
  }
  return out;
}

function formatText(value: string): string {
  if (/^[\x20-\x7e]*$/.test(value)) return `(${value.replace(/[\\()]/g, (char) => `\\${char}`)})`;
  let hex = "FEFF";
  for (let index = 0; index < value.length; index += 1) hex += value.charCodeAt(index).toString(16).padStart(4, "0");
  return `<${hex.toUpperCase()}>`;
}

export function formatValue(value: PdfValue): string {
  if (value === null) return "null";
  if (typeof value === "number") return formatNumber(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (value instanceof PdfRef) return `${value.id} 0 R`;
  if (value instanceof PdfName) return formatName(value.name);
  if (value instanceof PdfText) return formatText(value.text);
  if (value instanceof PdfHex) return `<${Array.from(value.bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}>`;
  if (Array.isArray(value)) return `[${value.map(formatValue).join(" ")}]`;
  const entries = Object.entries(value).filter((entry): entry is [string, PdfValue] => entry[1] !== undefined);
  return `<< ${entries.map(([key, item]) => `${formatName(key)} ${formatValue(item)}`).join(" ")} >>`;
}

export class PdfDocument {
  private readonly objects: (PdfValue | Stream | undefined)[] = [];

  /** Reserves an object number, for objects that refer to each other. */
  allocate(): PdfRef {
    this.objects.push(undefined);
    return new PdfRef(this.objects.length);
  }

  set(ref: PdfRef, value: PdfValue): PdfRef {
    this.objects[ref.id - 1] = value;
    return ref;
  }

  add(value: PdfValue): PdfRef {
    return this.set(this.allocate(), value);
  }

  /** Adds a stream, compressed with Flate unless `compress` is false. */
  addStream(data: Uint8Array | string, dict: { [key: string]: PdfValue | undefined } = {}, compress = true): PdfRef {
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
    const ref = this.allocate();
    this.objects[ref.id - 1] = compress
      ? { dict: { ...dict, Filter: name("FlateDecode") }, data: new Uint8Array(deflateSync(bytes)) }
      : { dict, data: bytes };
    return ref;
  }

  /** Writes the file: header, objects, cross-reference table and trailer. */
  toBytes(root: PdfRef, info?: PdfRef): Uint8Array {
    const encoder = new TextEncoder();
    const parts: Uint8Array[] = [];
    let length = 0;
    const push = (part: Uint8Array | string) => {
      const bytes = typeof part === "string" ? encoder.encode(part) : part;
      parts.push(bytes);
      length += bytes.length;
    };
    // The comment's high bytes tell file tools that the PDF holds binary data.
    push("%PDF-1.7\n");
    push(Uint8Array.of(0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a));

    const offsets: number[] = [];
    this.objects.forEach((object, index) => {
      if (object === undefined) throw new Error(`PDF object ${index + 1} was reserved but never set`);
      offsets.push(length);
      push(`${index + 1} 0 obj\n`);
      if (isStream(object)) {
        push(`${formatValue({ ...object.dict, Length: object.data.length })}\nstream\n`);
        push(object.data);
        push("\nendstream");
      } else {
        push(formatValue(object));
      }
      push("\nendobj\n");
    });

    const xref = length;
    push(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
    for (const offset of offsets) push(`${String(offset).padStart(10, "0")} 00000 n \n`);
    push(`trailer\n${formatValue({ Size: offsets.length + 1, Root: root, Info: info })}\nstartxref\n${xref}\n%%EOF\n`);

    const result = new Uint8Array(length);
    let at = 0;
    for (const part of parts) {
      result.set(part, at);
      at += part.length;
    }
    return result;
  }
}

function isStream(value: PdfValue | Stream): value is Stream {
  return typeof value === "object" && value !== null && "data" in value && value.data instanceof Uint8Array;
}
