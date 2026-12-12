// Runs the export pipeline for one note: render, walk and load pictures once, then write either
// a .docx or a PDF from the same model and preset, and save it.

import { access, mkdir, writeFile } from "node:fs/promises";
import { getFrontMatterInfo, normalizePath, type App, type TFile } from "obsidian";
import { textWidthPoints } from "../compile/word";
import { writeDocx } from "../docx/writer";
import { writeHtml } from "../html/writer";
import type { ImageSizing } from "../layout/pictures";
import type { Preset } from "../presets/types";
import { canvasMeasurer } from "../render/measure";
import { printHtmlToPdf } from "../pdf/print";
import { renderNote } from "../render/render";
import { walkBlocks } from "../walk/walker";
import type { Destination, ExportFormat } from "./destination";
import { loadImages } from "./load-images";

export interface ExportOptions {
  format: ExportFormat;
  preset: Preset;
  imageSizing: ImageSizing;
  destination: Destination;
}

export interface ExportResult {
  /** Where the file was written, vault-relative or absolute. */
  path: string;
  /** Sources of pictures that could not be loaded and were left out. */
  missingImages: string[];
}

export async function exportNote(app: App, file: TFile, options: ExportOptions): Promise<ExportResult> {
  const { format, preset, imageSizing, destination } = options;
  const content = await app.vault.cachedRead(file);
  const markdown = content.slice(getFrontMatterInfo(content).contentStart);

  const rendered = await renderNote(app, markdown, file.path, textWidthPoints(preset));
  let blocks;
  try {
    blocks = walkBlocks(rendered.root);
  } finally {
    rendered.dispose();
  }

  const missingImages = await loadImages(app, blocks, textWidthPoints(preset));
  const model = { title: file.basename, blocks };
  const writeOptions = { measureText: canvasMeasurer(), imageSizing };
  const data =
    format === "pdf"
      ? await printHtmlToPdf(writeHtml(model, preset, writeOptions), preset)
      : new Uint8Array(await writeDocx(model, preset, writeOptions));
  await save(app, destination, data);
  return { path: destination.path, missingImages };
}

/** The note's own folder, where exports go unless the user picks another. */
export function noteFolder(file: TFile): string {
  return file.parent && !file.parent.isRoot() ? file.parent.path : "";
}

async function save(app: App, destination: Destination, data: Uint8Array): Promise<void> {
  if (destination.kind === "filesystem") {
    await mkdir(destination.folder, { recursive: true });
    await writeFile(destination.path, data);
    return;
  }
  const buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  const path = normalizePath(destination.path);
  if (destination.folder && !app.vault.getFolderByPath(normalizePath(destination.folder))) {
    await app.vault.createFolder(normalizePath(destination.folder));
  }
  const existing = app.vault.getFileByPath(path);
  if (existing) await app.vault.modifyBinary(existing, buffer);
  else await app.vault.createBinary(path, buffer);
}

/** Whether an export would replace an existing file. */
export async function destinationExists(app: App, destination: Destination): Promise<boolean> {
  if (destination.kind === "vault") return app.vault.getAbstractFileByPath(normalizePath(destination.path)) !== null;
  return access(destination.path).then(
    () => true,
    () => false,
  );
}
