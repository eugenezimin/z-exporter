// Runs the export pipeline for one note: render, walk, write, and save the .docx beside the note.

import { getFrontMatterInfo, normalizePath, type App, type TFile } from "obsidian";
import { textWidthPoints } from "../compile/word";
import { writeDocx } from "../docx/writer";
import type { Preset } from "../presets/types";
import { canvasMeasurer } from "../render/measure";
import { renderNote } from "../render/render";
import { loadImages } from "./load-images";
import { walkBlocks } from "../walk/walker";

export interface ExportResult {
  file: TFile;
  /** Sources of pictures that could not be loaded and were left out. */
  missingImages: string[];
}

export async function exportNote(app: App, file: TFile, preset: Preset): Promise<ExportResult> {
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
  const data = await writeDocx({ title: file.basename, blocks }, preset, { measureText: canvasMeasurer() });
  return { file: await save(app, outputPath(file), data), missingImages };
}

function outputPath(file: TFile): string {
  const folder = file.parent && !file.parent.isRoot() ? `${file.parent.path}/` : "";
  return normalizePath(`${folder}${file.basename}.docx`);
}

async function save(app: App, path: string, data: ArrayBuffer): Promise<TFile> {
  const existing = app.vault.getFileByPath(path);
  if (existing) {
    await app.vault.modifyBinary(existing, data);
    return existing;
  }
  return app.vault.createBinary(path, data);
}
