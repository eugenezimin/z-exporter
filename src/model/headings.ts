// Finds the heading an internal link points at. Obsidian compares heading paths without
// punctuation or case, matching `#Heading` and `#Parent#Child` the same way.

import type { Inline } from "./types";

export interface HeadingLike {
  level: number;
  title: string;
}

/** Punctuation Obsidian ignores when matching a heading link (see its `Ka` helper). */
const PUNCTUATION = /[!"#$%&()*+,.:;<=>?@^`{|}~/[\]\\\r\n]/g;

/** The plain text a heading is known by, without inline formatting. */
export function headingText(content: readonly Inline[]): string {
  return content.map((inline) => (inline.kind === "text" ? inline.text : "")).join("").trim();
}

/** A heading title or linkpath part as Obsidian compares them. */
export function normalizeHeading(text: string): string {
  return text.normalize("NFC").replace(PUNCTUATION, " ").replace(/\s+/g, " ").trim().toLowerCase();
}

/** Whether a link target such as `#^a1b2c3` points at a block of a note rather than at a heading. */
export function isBlockReference(target: string): boolean {
  return target.split("#").some((part) => part.trim().startsWith("^"));
}

/**
 * The heading a `#Heading` or `#Parent#Child` link target points at, if the note has one. A block
 * reference never names a heading, even when a heading's text matches the block's id.
 */
export function findHeading<T extends HeadingLike>(headings: readonly T[], target: string): T | undefined {
  if (isBlockReference(target)) return undefined;
  const parts = target
    .split("#")
    .map(normalizeHeading)
    .filter((part) => part !== "");
  if (parts.length === 0) return undefined;
  if (parts.length === 1) return headings.find((heading) => normalizeHeading(heading.title) === parts[0]);

  // Nested heading links walk down the heading levels under the matching parent heading.
  let part = 0;
  let level = 0;
  let found: T | undefined;
  for (const heading of headings) {
    if (found && heading.level <= level) break;
    if (!found && heading.level > level && normalizeHeading(heading.title) === parts[part]) {
      part += 1;
      level = heading.level;
      if (part === parts.length) found = heading;
    }
  }
  return found;
}

/** A unique HTML id stem for a heading. */
export function headingSlug(title: string): string {
  return normalizeHeading(title).replace(/ /g, "-") || "section";
}
