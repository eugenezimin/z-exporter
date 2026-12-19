// Decides where an export goes. Vault-relative folders stay in the vault, so Obsidian sees the
// file; absolute folders (or ~) write straight to disk, unless they point back inside the vault.

export type Destination =
  | { kind: "vault"; folder: string; path: string }
  | { kind: "filesystem"; folder: string; path: string };

/** The note's own folder as the dialog shows it, with "/" for the vault root. */
export function displayFolder(vaultFolder: string): string {
  return vaultFolder === "" || vaultFolder === "/" ? "/" : vaultFolder;
}

export type ExportFormat = "docx" | "pdf" | "html";

export const EXPORT_FORMATS: readonly ExportFormat[] = ["docx", "pdf", "html"];

const EXPORT_EXTENSION = /\.(docx|pdf|html)$/i;

/** The file name without an export extension and without characters no file system accepts. */
export function baseFileName(name: string): string {
  const cleaned = name.trim().replace(/[\\/:*?"<>|]/g, "-").replace(EXPORT_EXTENSION, "").trim();
  return cleaned || "Untitled";
}

/** The file name with the extension of the chosen format. */
export function outputFileName(name: string, format: ExportFormat): string {
  return `${baseFileName(name)}.${format}`;
}

function isAbsolute(folder: string): boolean {
  return (folder.startsWith("/") && folder !== "/") || folder.startsWith("~") || /^[a-z]:[\\/]/i.test(folder);
}

function trimSlashes(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "").replace(/^\.?\/+/, "");
}

export function resolveDestination(
  folder: string,
  fileName: string,
  format: ExportFormat,
  vaultBasePath: string,
  homeDir: string,
): Destination {
  const name = outputFileName(fileName, format);
  const input = folder.trim();

  if (isAbsolute(input)) {
    const absolute = (input.startsWith("~") ? homeDir + input.slice(1) : input).replace(/\\/g, "/").replace(/\/+$/, "");
    const base = vaultBasePath.replace(/\\/g, "/").replace(/\/+$/, "");
    if (absolute === base || absolute.startsWith(`${base}/`)) {
      const inside = absolute.slice(base.length + 1);
      return { kind: "vault", folder: inside, path: inside ? `${inside}/${name}` : name };
    }
    return { kind: "filesystem", folder: absolute, path: `${absolute}/${name}` };
  }

  const inside = trimSlashes(input);
  return { kind: "vault", folder: inside, path: inside ? `${inside}/${name}` : name };
}
