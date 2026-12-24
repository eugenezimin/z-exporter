// Format-independent helpers for pictures: finding them in the model and recognizing their bytes.

import type { Block, Image, ImageData, Inline } from "../model/types";

/** The media type of each picture format the model holds. */
export const IMAGE_MIME: Record<ImageData["type"], string> = {
  png: "image/png",
  jpg: "image/jpeg",
  gif: "image/gif",
  bmp: "image/bmp",
  svg: "image/svg+xml",
};

/** How far into a file the <svg> element may start, after an XML declaration, comments or a doctype. */
const SVG_SNIFF_BYTES = 4096;

/** Recognizes the formats the model holds from their leading bytes. */
export function sniffImageType(bytes: Uint8Array): ImageData["type"] | undefined {
  const starts = (...signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
  if (starts(0x89, 0x50, 0x4e, 0x47)) return "png";
  if (starts(0xff, 0xd8, 0xff)) return "jpg";
  if (starts(0x47, 0x49, 0x46, 0x38)) return "gif";
  if (starts(0x42, 0x4d)) return "bmp";
  const head = new TextDecoder().decode(bytes.subarray(0, SVG_SNIFF_BYTES)).replace(/^\uFEFF/, "").trimStart();
  if (head.startsWith("<") && /<svg[\s>]/.test(head)) return "svg";
  return undefined;
}

/** Every picture in the document, in reading order, including those in lists and tables. */
export function collectImages(blocks: Block[]): Image[] {
  const images: Image[] = [];
  const fromInlines = (inlines: Inline[]) => {
    for (const inline of inlines) if (inline.kind === "image") images.push(inline);
  };
  const visit = (block: Block) => {
    switch (block.kind) {
      case "heading":
      case "paragraph":
        fromInlines(block.content);
        break;
      case "list":
        block.items.forEach((item) => item.blocks.forEach(visit));
        break;
      case "table":
        [block.header, ...block.rows].forEach((row) => row.forEach((cell) => fromInlines(cell.content)));
        break;
      case "code":
      case "rule":
        break;
    }
  };
  blocks.forEach(visit);
  return images;
}

/**
 * Maps the URL Obsidian gives a local picture (app://<id>/<absolute path>?<mtime>) to a path
 * inside the vault, or undefined when the URL points elsewhere.
 */
export function vaultPathFromResourceUrl(src: string, vaultBasePath: string): string | undefined {
  const match = /^app:\/\/[^/]+(\/.*?)(?:\?.*)?$/.exec(src);
  if (!match?.[1]) return undefined;
  const absolute = decodeURIComponent(match[1]);
  const base = vaultBasePath.replace(/\/+$/, "") + "/";
  return absolute.startsWith(base) ? absolute.slice(base.length) : undefined;
}

/** The bytes of a `data:` URL, base64 or percent-encoded, or undefined for any other URL. */
export function bytesFromDataUrl(src: string): Uint8Array<ArrayBuffer> | undefined {
  const match = /^data:[^,]*?(;base64)?,(.*)$/is.exec(src);
  if (!match) return undefined;
  const payload = match[2] ?? "";
  if (match[1]) return Uint8Array.from(atob(payload), (char) => char.charCodeAt(0));
  return new TextEncoder().encode(decodeURIComponent(payload));
}

/** A picture as a base64 `data:` URL, as an HTML page embeds it or an <img> decodes it. */
export function dataUrl(data: ImageData): string {
  return bytesDataUrl(data.bytes, IMAGE_MIME[data.type]);
}

/** Any bytes as a base64 `data:` URL of the given media type. */
export function bytesDataUrl(bytes: Uint8Array, mime: string): string {
  return `data:${mime};base64,${base64(bytes)}`;
}

function base64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64");
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
