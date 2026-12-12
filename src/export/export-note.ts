// Runs the export pipeline for one note: render, walk and load pictures once, then write either
// a .docx or a PDF from the same model and preset, and save it.

import { access, mkdir, writeFile } from "node:fs/promises";
import { getFrontMatterInfo, normalizePath, type App, type TFile } from "obsidian";
import { textWidthPoints } from "../compile/word";
import { writeDocx } from "../docx/writer";
import { writeHtml } from "../html/writer";
import type { ImageSizing } from "../layout/pictures";
import type { Preset } from "../presets/types";
import { loadRegularFaces } from "../fonts/load";
import { fontMeasurer } from "../fonts/metrics";
import { canvasMeasurer } from "../render/measure";
import { printHtmlToPdf } from "../pdf/print";
import { renderNote } from "../render/render";
import { walkBlocks } from "../walk/walker";
import type { Destination, ExportFormat } from "./destination";
import { loadImages } from "./load-images";

export interface ExportOptions {
  format: ExportFormat;
  /** Called as each stage starts, so the user can see where a long export is. */
  onStage?: (stage: string) => void;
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
  const startedAt = performance.now();
  const stage = (name: string) => {
    console.debug(`Z-Exporter: ${name} (${Math.round(performance.now() - startedAt)} ms)`);
    options.onStage?.(name);
  };
  const content = await app.vault.cachedRead(file);
  const markdown = content.slice(getFrontMatterInfo(content).contentStart);

  stage("rendering the note");
  const rendered = await renderNote(app, markdown, file.path, textWidthPoints(preset));
  let blocks;
  try {
    blocks = walkBlocks(rendered.root);
  } finally {
    rendered.dispose();
  }

  stage("loading pictures");
  const missingImages = await loadImages(app, blocks, textWidthPoints(preset));
  const model = { title: file.basename, blocks };
  // List markers are measured with the installed font files, as Word measures them; a family that
  // isn't installed falls back to the browser's measurement.
  const fonts = await loadRegularFaces([preset.fonts.body]);
  const writeOptions = { measureText: fontMeasurer(fonts, canvasMeasurer()), imageSizing };
  let data: Uint8Array;
  if (format === "pdf") {
    stage("laying out the PDF");
    const html = writeHtml(model, preset, writeOptions);
    stage("printing the PDF");
    data = await printHtmlToPdf(html, preset);
  } else {
    stage("writing the Word file");
    data = new Uint8Array(await writeDocx(model, preset, writeOptions));
  }
  stage("saving");
  await save(app, destination, data);
  stage("done");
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
