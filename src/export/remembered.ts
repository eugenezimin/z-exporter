// Remembers destinations the user picked on purpose, per note and per source folder, so the
// export dialog offers them again. Choosing the note's own folder forgets them.

import { baseFileName, displayFolder } from "./destination";

export interface NoteDestination {
  folder: string;
  /** File name without an extension, which follows the export format. */
  fileName: string;
}

export interface RememberedDestinations {
  /** Last explicit choice per note path. */
  notes: Record<string, NoteDestination>;
  /** Last explicit folder for notes in a source folder ("" is the vault root). */
  folders: Record<string, string>;
}

export type DestinationSource = "note" | "folder" | "default";

export function emptyDestinations(): RememberedDestinations {
  return { notes: {}, folders: {} };
}

/** Compares folders as typed: trims spaces and trailing slashes, and writes the root as "/". */
export function normalizeFolder(folder: string): string {
  const trimmed = folder.trim().replace(/[\\/]+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

export function recallDestination(
  memory: RememberedDestinations,
  notePath: string,
  sourceFolder: string,
  basename: string,
): NoteDestination & { source: DestinationSource } {
  const note = memory.notes[notePath];
  if (note) return { folder: note.folder, fileName: baseFileName(note.fileName), source: "note" };
  const folder = memory.folders[sourceFolder];
  if (folder !== undefined) return { folder, fileName: baseFileName(basename), source: "folder" };
  return { folder: displayFolder(sourceFolder), fileName: baseFileName(basename), source: "default" };
}

export function rememberDestination(
  memory: RememberedDestinations,
  notePath: string,
  sourceFolder: string,
  basename: string,
  chosen: NoteDestination,
): RememberedDestinations {
  const folder = normalizeFolder(chosen.folder);
  const fileName = baseFileName(chosen.fileName);
  const defaultFolder = folder === normalizeFolder(displayFolder(sourceFolder));
  const defaultName = fileName === baseFileName(basename);

  const notes = { ...memory.notes };
  const folders = { ...memory.folders };
  if (defaultFolder && defaultName) delete notes[notePath];
  else notes[notePath] = { folder, fileName };
  if (defaultFolder) delete folders[sourceFolder];
  else folders[sourceFolder] = folder;
  return { notes, folders };
}

/** Moves remembered entries when a note or folder is renamed or moved. */
export function renameRemembered(memory: RememberedDestinations, oldPath: string, newPath: string): RememberedDestinations {
  const move = (path: string) =>
    path === oldPath ? newPath : path.startsWith(`${oldPath}/`) ? newPath + path.slice(oldPath.length) : path;
  const remap = <T>(record: Record<string, T>) =>
    Object.fromEntries(Object.entries(record).map(([path, value]) => [move(path), value]));
  return { notes: remap(memory.notes), folders: remap(memory.folders) };
}

/** Drops remembered entries for a deleted note or folder. */
export function forgetRemembered(memory: RememberedDestinations, path: string): RememberedDestinations {
  const keep = <T>(record: Record<string, T>) =>
    Object.fromEntries(Object.entries(record).filter(([key]) => key !== path && !key.startsWith(`${path}/`)));
  return { notes: keep(memory.notes), folders: keep(memory.folders) };
}
