// Loads the bytes of every picture in the model so the writer can embed them. Local pictures
// are read from the vault; formats Word can't embed directly are converted to PNG.

import { FileSystemAdapter, requestUrl, type App } from "obsidian";
import { bytesDataUrl, bytesFromDataUrl, collectImages, IMAGE_MIME, sniffImageType, vaultPathFromResourceUrl } from "../images/images";
import { drawioWebappPath } from "../images/drawio";
import { inlineSvgImages, type FetchBytes } from "../images/svg";
import type { Block, Image, ImageData } from "../model/types";

const PX_TO_PT = 0.75;
/** Vector and unusual formats are rasterized at twice their rendered size so they stay sharp in print. */
const RASTER_SCALE = 2;

/**
 * Loads every picture and returns the sources that could not be loaded. Converted pictures are
 * rasterized at least `minWidth` points wide, so stretching them to the page keeps them sharp.
 */
export async function loadImages(
  app: App,
  blocks: Block[],
  minWidth: number,
  /** Formats the output can embed as they are; anything else is converted to PNG. */
  keep: ReadonlySet<ImageData["type"]> = new Set(["png", "jpg", "gif", "bmp"]),
): Promise<string[]> {
  const failed: string[] = [];
  const fetchLinked = linkedPictureFetcher(app);
  await Promise.all(
    collectImages(blocks).map(async (image) => {
      try {
        await loadImage(app, image, minWidth, keep, fetchLinked);
      } catch (error) {
        console.warn("Z-Exporter could not load a picture", image.src, error);
        failed.push(image.src);
      }
    }),
  );
  return failed;
}

async function loadImage(
  app: App,
  image: Image,
  minWidth: number,
  keep: ReadonlySet<ImageData["type"]>,
  fetchLinked: FetchBytes,
): Promise<void> {
  let bytes = await readBytes(app, image.src);
  const type = sniffImageType(bytes);
  if (type === "svg") bytes = new TextEncoder().encode(await inlineSvgImages(new TextDecoder().decode(bytes), fetchLinked));
  const mime = type ? IMAGE_MIME[type] : "application/octet-stream";
  const bitmap = await createImageBitmap(new Blob([bytes], { type: mime })).catch(() => undefined);

  if (image.width <= 0 || image.height <= 0) {
    const size = bitmap ?? (await decodeElement(bytes, mime));
    image.width = size.width * PX_TO_PT;
    image.height = size.height * PX_TO_PT;
  }
  bitmap?.close();

  image.data = type && keep.has(type) ? { type, bytes } : { type: "png", bytes: await rasterize(bytes, mime, image, minWidth) };
}

/**
 * Fetches the pictures SVGs link to, each once per export. A draw.io library icon comes from the
 * Drawio plugin's offline copy of draw.io when the vault has one, and from the web otherwise.
 */
function linkedPictureFetcher(app: App): FetchBytes {
  const fetched = new Map<string, Promise<Uint8Array>>();
  const fetchOne = async (url: string): Promise<Uint8Array> => {
    const local = drawioWebappPath(url, app.vault.configDir);
    if (local !== undefined && (await app.vault.adapter.exists(local))) return new Uint8Array(await app.vault.adapter.readBinary(local));
    return new Uint8Array((await requestUrl({ url })).arrayBuffer);
  };
  return (url) => {
    let bytes = fetched.get(url);
    if (!bytes) {
      bytes = fetchOne(url);
      fetched.set(url, bytes);
    }
    return bytes;
  };
}

async function readBytes(app: App, src: string): Promise<Uint8Array<ArrayBuffer>> {
  const adapter = app.vault.adapter;
  const vaultPath = adapter instanceof FileSystemAdapter ? vaultPathFromResourceUrl(src, adapter.getBasePath()) : undefined;
  if (vaultPath !== undefined) return new Uint8Array(await adapter.readBinary(vaultPath));
  if (/^https?:/i.test(src)) return new Uint8Array((await requestUrl({ url: src })).arrayBuffer);
  const inline = bytesFromDataUrl(src);
  if (inline) return inline;
  throw new Error(`Unsupported picture source ${src.slice(0, 80)}`);
}

/**
 * SVG often can't become an ImageBitmap directly, but an <img> element decodes it. The element
 * loads a data URL, not a blob URL: Chromium marks a canvas unreadable once it draws an SVG with
 * HTML inside it (a <foreignObject>, as draw.io writes its labels) that came from a blob URL.
 */
async function decodeElement(bytes: Uint8Array, mime: string): Promise<HTMLImageElement> {
  const img = createEl("img", { attr: { src: bytesDataUrl(bytes, mime) } });
  await img.decode();
  return img;
}

async function rasterize(bytes: Uint8Array, mime: string, image: Image, minWidth: number): Promise<Uint8Array<ArrayBuffer>> {
  const source = await decodeElement(bytes, mime);
  const canvas = createEl("canvas");
  const width = Math.max(image.width, minWidth);
  canvas.width = Math.max(1, Math.round((width / PX_TO_PT) * RASTER_SCALE));
  canvas.height = Math.max(1, Math.round(((width * image.height) / image.width / PX_TO_PT) * RASTER_SCALE));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D context is unavailable");
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!png) throw new Error("Could not encode the picture as PNG");
  return new Uint8Array(await png.arrayBuffer());
}
