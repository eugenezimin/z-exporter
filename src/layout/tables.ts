// Table column widths shared by every output format.

import type { Table } from "../model/types";
import type { Preset } from "../presets/types";

/**
 * Keeps the proportions of the rendered columns, or makes them equal when the layout gave none.
 * Full-width tables stretch to the available width; others only shrink when they're too wide.
 */
export function columnWidths(table: Table, available: number, preset: Preset): number[] {
  const count = Math.max(table.header.length, ...table.rows.map((cells) => cells.length), 1);
  const measured = table.columnWidths.length === count ? table.columnWidths : [];
  if (measured.length === 0) return Array.from({ length: count }, () => available / count);
  const total = measured.reduce((sum, width) => sum + width, 0);
  const stretch = preset.table.width === "full" || total > available;
  return stretch ? measured.map((width) => (width * available) / total) : measured;
}
