// Loads installed fonts from disk, once per face.

import { FileSystemAdapter } from "obsidian";
import { resolveFace } from "./resolve";
import { parseFont, type SfntFont } from "./sfnt";
import { systemFaces, type InstalledFace } from "./system-fonts";

const loaded = new Map<string, Promise<SfntFont>>();

export function loadFace(face: InstalledFace): Promise<SfntFont> {
  const key = `${face.path}#${face.index}`;
  let font = loaded.get(key);
  if (!font) {
    font = FileSystemAdapter.readLocalFile(face.path).then((bytes) => parseFont(new Uint8Array(bytes), face.index));
    loaded.set(key, font);
  }
  return font;
}

/** The regular face of each family that is installed; families that aren't are left out. */
export async function loadRegularFaces(families: Iterable<string>): Promise<Map<string, SfntFont>> {
  const faces = await systemFaces();
  const result = new Map<string, SfntFont>();
  for (const family of new Set(families)) {
    const resolved = resolveFace(faces, { family, bold: false, italic: false });
    if (!resolved) continue;
    try {
      result.set(family, await loadFace(resolved.face));
    } catch (error) {
      console.warn("Z-Exporter could not load a font", family, error);
    }
  }
  return result;
}
