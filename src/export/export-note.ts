// Runs the export pipeline for one note: render, walk and load pictures once, then write a .docx,
// a PDF or an HTML page from the same model and preset, and save it. The dialog's preview runs the
// first half, preparing the note, too.

// Obsidian can create folders anywhere but has no API for writing files outside the vault.
import { access, writeFile } from "node:fs/promises";
import { FileSystemAdapter, getFrontMatterInfo, normalizePath, type App, type TFile } from "obsidian";
import type { MeasureText } from "../compile/measure";
import { textWidthPoints } from "../compile/word";
import { writeDocx } from "../docx/writer";
import { writeHtml } from "../html/writer";
import type { ImageSizing } from "../layout/pictures";
import type { DocumentModel, ImageData } from "../model/types";
import type { Preset } from "../presets/types";
import { loadRegularFaces } from "../fonts/load";
import { fontMeasurer } from "../fonts/metrics";
import { canvasMeasurer } from "../render/measure";
import { printHtmlToPdf } from "../pdf/print";
import { systemFontSource } from "../pdf/system-font-source";
import { writePdf } from "../pdf/writer";
import { layoutDocument } from "../typeset/document";
import { renderNote } from "../render/render";
import { localizeSelfLinks, walkBlocks } from "../walk/walker";
import type { PdfEngine } from "../settings";
import type { Destination, ExportFormat } from "./destination";
import { collectImages } from "../images/images";
import { loadImages } from "./load-images";

export interface ExportOptions {
  format: ExportFormat;
  pdfEngine: PdfEngine;
  /** Called as each stage starts, so the user can see where a long export is. */
  onStage?: (stage: string) => void;
  preset: Preset;
  imageSizing: ImageSizing;
  /** Lays an HTML page out on the preset's paper; off, it fills the browser window. */
  htmlPageSizing: boolean;
  destination: Destination;
}

export interface ExportResult {
  /** Where the file was written, vault-relative or absolute. */
  path: string;
  /** Sources of pictures that could not be loaded and were left out. */
  missingImages: string[];
  /** Names of draw.io diagrams that nothing drew, which were left out. */
  missingDiagrams: string[];
  /** Fonts that had to be replaced, described for the user. */
  substitutions: string[];
}

export interface PreparedNote {
  model: DocumentModel;
  /** Sources of pictures that could not be loaded and were left out. */
  missingImages: string[];
  /** Names of draw.io diagrams that nothing drew, which were left out. */
  missingDiagrams: string[];
}

/**
 * Renders a note in a column as wide as the page's text and turns it into the document model,
 * with every picture loaded. Pictures in formats outside `keep` are converted to PNG.
 */
export async function prepareNote(
  app: App,
  file: TFile,
  textWidth: number,
  keep: ReadonlySet<ImageData["type"]>,
  stage: (name: string) => void = () => {},
): Promise<PreparedNote> {
  const content = await app.vault.cachedRead(file);
  const markdown = content.slice(getFrontMatterInfo(content).contentStart);

  stage("rendering the note");
  const rendered = await renderNote(app, markdown, file.path, textWidth);
  let blocks;
  try {
    localizeSelfLinks(rendered.root, (linkpath) => resolvesTo(app, linkpath, file));
    blocks = walkBlocks(rendered.root);
  } finally {
    rendered.dispose();
  }

  stage("loading pictures");
  const missingImages = await loadImages(app, blocks, textWidth, keep);
  // The walker leaves a diagram that wasn't drawn as a picture without a source, named by its alt text.
  const missingDiagrams = collectImages(blocks)
    .filter((image) => image.src === "")
    .map((image) => image.alt);
  return { model: { title: file.basename, blocks }, missingImages, missingDiagrams };
}

/**
 * The HTML page an export saves: one file with the pictures inside it as data URLs, so it can be
 * moved or sent on its own. The dialog's preview shows the same page.
 */
export async function writeHtmlPage(
  model: DocumentModel,
  preset: Preset,
  imageSizing: ImageSizing,
  paged: boolean,
  measureText?: MeasureText,
): Promise<string> {
  return writeHtml(model, preset, { measureText: measureText ?? (await markerMeasurer(preset)), imageSizing, screen: true, paged });
}

/**
 * Measures list markers with the installed font files, as Word measures them; a family that isn't
 * installed falls back to the browser's measurement.
 */
async function markerMeasurer(preset: Preset): Promise<MeasureText> {
  return fontMeasurer(await loadRegularFaces([preset.fonts.body]), canvasMeasurer());
}

export async function exportNote(app: App, file: TFile, options: ExportOptions): Promise<ExportResult> {
  const { format, pdfEngine, preset, imageSizing, htmlPageSizing, destination } = options;
  const builtin = format === "pdf" && pdfEngine === "builtin";
  const startedAt = performance.now();
  const stage = (name: string) => {
    console.debug(`Z-Exporter: ${name} (${Math.round(performance.now() - startedAt)} ms)`);
    options.onStage?.(name);
  };
  const keep = keptFormats(format, builtin);
  const { model, missingImages, missingDiagrams } = await prepareNote(app, file, textWidthPoints(preset), keep, stage);
  const substitutions: string[] = [];
  const writeOptions = { measureText: await markerMeasurer(preset), imageSizing };
  let data: Uint8Array;
  if (builtin) {
    stage("loading fonts");
    const source = await systemFontSource([preset.fonts.body, preset.fonts.heading, preset.fonts.mono]);
    for (const { family, substitute, reason } of source.substitutions) {
      substitutions.push(`${substitute} replaced ${family} (${reason === "missing" ? "not installed" : "its license forbids embedding"})`);
    }
    stage("laying out the PDF");
    const laid = layoutDocument(model, preset, source.fonts, { imageSizing });
    stage("writing the PDF");
    data = writePdf(laid, { title: file.basename });
  } else if (format === "pdf") {
    stage("laying out the PDF");
    const html = writeHtml(model, preset, { ...writeOptions, pageNumbers: false });
    stage("printing the PDF");
    data = await printHtmlToPdf(html, preset);
  } else if (format === "html") {
    stage("writing the HTML page");
    data = new TextEncoder().encode(await writeHtmlPage(model, preset, imageSizing, htmlPageSizing, writeOptions.measureText));
  } else {
    stage("writing the Word file");
    data = new Uint8Array(await writeDocx(model, preset, writeOptions));
  }
  stage("saving");
  await save(app, destination, data);
  stage("done");
  return { path: destination.path, missingImages, missingDiagrams, substitutions };
}

/**
 * The picture formats an export embeds as they are; anything else is converted to PNG. The built-in
 * PDF writer embeds PNG and JPEG, and Word also takes GIF and BMP. Word could hold SVG too, but it
 * ignores the HTML inside it, where draw.io keeps every label, so only browsers, which show the
 * HTML page and print the Chrome PDF, get SVG as it is.
 */
function keptFormats(format: ExportFormat, builtin: boolean): Set<ImageData["type"]> {
  if (builtin) return new Set(["png", "jpg"]);
  if (format === "docx") return new Set(["png", "jpg", "gif", "bmp"]);
  return new Set(["png", "jpg", "gif", "bmp", "svg"]);
}

/** Whether a link path resolves to this file, as Obsidian resolves it from the file itself. */
function resolvesTo(app: App, linkpath: string, file: TFile): boolean {
  const resolve = (path: string) => app.metadataCache.getFirstLinkpathDest(path, file.path)?.path;
  // A Markdown link may spell out the extension, as in [text](Note.md#Heading).
  return (resolve(linkpath) ?? (linkpath.endsWith(".md") ? resolve(linkpath.slice(0, -3)) : undefined)) === file.path;
}

/** The note's own folder, where exports go unless the user picks another. */
export function noteFolder(file: TFile): string {
  return file.parent && !file.parent.isRoot() ? file.parent.path : "";
}

async function save(app: App, destination: Destination, data: Uint8Array): Promise<void> {
  if (destination.kind === "filesystem") {
    await FileSystemAdapter.mkdir(destination.folder);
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
