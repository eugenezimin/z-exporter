import type { ColorRef, Preset } from "./types";

const HEX = /^#[0-9a-f]{6}$/i;

/** Resolves a color reference to a six-digit hex string without the leading "#". */
export function resolveColor(preset: Preset, ref: ColorRef): string {
  const value = HEX.test(ref) ? ref : preset.colors[ref];
  if (value === undefined || !HEX.test(value)) {
    throw new Error(`Preset "${preset.id}" has an unknown or invalid color "${ref}"`);
  }
  return value.slice(1).toUpperCase();
}
