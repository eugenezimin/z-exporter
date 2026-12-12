// Lists the font families installed on this computer by reading the system font folders.

import { open, readdir } from "node:fs/promises";
import { homedir, platform } from "node:os";
import path from "node:path";
import { readFontFaces, type FontFace, type ReadAt } from "./font-file";

/** A face of an installed font, with the file it lives in. */
export interface InstalledFace extends FontFace {
  path: string;
}

export interface FontFamily {
  name: string;
  monospace: boolean;
}

const FONT_FILE = /\.(ttf|otf|ttc|otc)$/i;
const MAX_DEPTH = 4;
/** Names that mark a family as monospace even when its files don't set the fixed-pitch flag. */
const MONO_NAME = /mono(?!type)|code\b|coder|courier|consol|menlo|terminal/i;

function fontFolders(): string[] {
  const home = homedir();
  switch (platform()) {
    case "darwin":
      return ["/System/Library/Fonts", "/Library/Fonts", path.join(home, "Library/Fonts")];
    case "win32": {
      const windows = process.env.WINDIR ?? "C:\\Windows";
      const local = process.env.LOCALAPPDATA ?? path.join(home, "AppData", "Local");
      return [path.join(windows, "Fonts"), path.join(local, "Microsoft", "Windows", "Fonts")];
    }
    default:
      return ["/usr/share/fonts", "/usr/local/share/fonts", path.join(home, ".local/share/fonts"), path.join(home, ".fonts")];
  }
}

async function fontFiles(folder: string, depth = 0): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) return depth < MAX_DEPTH ? fontFiles(full, depth + 1) : [];
      return FONT_FILE.test(entry.name) ? [full] : [];
    }),
  );
  return nested.flat();
}

async function facesOf(file: string): Promise<InstalledFace[]> {
  const handle = await open(file, "r");
  try {
    const read: ReadAt = async (offset, length) => {
      const buffer = new Uint8Array(length);
      const { bytesRead } = await handle.read(buffer, 0, length, offset);
      return buffer.subarray(0, bytesRead);
    };
    return (await readFontFaces(read)).map((face) => ({ ...face, path: file }));
  } finally {
    await handle.close();
  }
}

/** Merges faces into families, sorted by name; hidden system families (".SF NS") are left out. */
export function mergeFamilies(faces: { family: string; monospace: boolean }[]): FontFamily[] {
  const families = new Map<string, FontFamily>();
  for (const face of faces) {
    if (face.family.startsWith(".")) continue;
    const known = families.get(face.family);
    const monospace = face.monospace || MONO_NAME.test(face.family);
    families.set(face.family, { name: face.family, monospace: (known?.monospace ?? false) || monospace });
  }
  return [...families.values()].sort((a, b) => a.name.localeCompare(b.name));
}

let cachedFaces: Promise<InstalledFace[]> | undefined;

/** Every face of every installed font, read once per session. Unreadable files are skipped. */
export function systemFaces(): Promise<InstalledFace[]> {
  cachedFaces ??= (async () => {
    const files = (await Promise.all(fontFolders().map((folder) => fontFiles(folder)))).flat();
    return (await Promise.all(files.map((file) => facesOf(file).catch(() => [])))).flat();
  })();
  return cachedFaces;
}

/** Installed font families, for the font picker. */
export async function systemFonts(): Promise<FontFamily[]> {
  return mergeFamilies(await systemFaces());
}
