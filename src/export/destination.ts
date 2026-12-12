// Decides where an export goes. Vault-relative folders stay in the vault, so Obsidian sees the
// file; absolute folders (or ~) write straight to disk, unless they point back inside the vault.

export type Destination =
  | { kind: "vault"; folder: string; path: string }
  | { kind: "filesystem"; folder: string; path: string };

/** The note's own folder as the dialog shows it, with "/" for the vault root. */
export function displayFolder(vaultFolder: string): string {
  return vaultFolder === "" || vaultFolder === "/" ? "/" : vaultFolder;
}

/** Ensures a .docx extension and removes characters no file system accepts. */
export function docxFileName(name: string): string {
  const cleaned = name.trim().replace(/[\\/:*?"<>|]/g, "-") || "Untitled";
  return /\.docx$/i.test(cleaned) ? cleaned : `${cleaned}.docx`;
}

function isAbsolute(folder: string): boolean {
  return (folder.startsWith("/") && folder !== "/") || folder.startsWith("~") || /^[a-z]:[\\/]/i.test(folder);
}

function trimSlashes(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "").replace(/^\.?\/+/, "");
}

export function resolveDestination(folder: string, fileName: string, vaultBasePath: string, homeDir: string): Destination {
  const name = docxFileName(fileName);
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
