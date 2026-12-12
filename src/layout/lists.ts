// List geometry shared by every output format, so markers and item text land in the same place.

import type { Preset } from "../presets/types";

/**
 * Where one list sits, in points. The marker (bullet or number) starts at `markerStart` and the
 * item text at `markerStart + markerBox`, so the box must hold the widest marker plus a gap.
 */
export interface ListGeometry {
  depth: number;
  markerStart: number;
  markerBox: number;
}

/** The markers a list will show, so the widest one can be measured. */
export function listMarkers(preset: Preset, ordered: boolean, start: number, count: number, depth: number): string[] {
  if (!ordered) {
    const { bullets } = preset.lists;
    return [bullets[depth % bullets.length] ?? "•"];
  }
  return Array.from({ length: Math.max(count, 1) }, (_, index) => `${start + index}.`);
}

/**
 * Sizes the marker box to the widest marker plus the preset gap, never below the preset hanging
 * indent. Word jumps to its next default tab stop when a number outgrows the box, so the box
 * has to grow with the numbers, and it grows only as much as they need.
 */
export function listGeometry(preset: Preset, widestMarker: number, parent: ListGeometry | undefined): ListGeometry {
  const { indent, hanging, gap } = preset.lists;
  const markerBox = Math.max(hanging, Math.ceil((widestMarker + gap) * 2) / 2);
  if (!parent) return { depth: 0, markerStart: 0, markerBox };
  // A nested list keeps its offset from the parent's text, so it moves when the parent's box grows.
  const parentTextStart = parent.markerStart + parent.markerBox;
  return { depth: parent.depth + 1, markerStart: parentTextStart + indent - hanging, markerBox };
}

/** Left edge of the item text, which later paragraphs of the item align with. */
export function listTextStart(geometry: ListGeometry): number {
  return geometry.markerStart + geometry.markerBox;
}
