// Pours blocks of rows into pages. A row has a height and draws itself where it is placed; a row
// that can split (a code box, a table row) gives up part of itself when it doesn't fit. The rules
// follow Word's defaults: at least two lines of a paragraph on each side of a break, headings kept
// with what follows them, and a table's header row repeated on every page the table reaches.

import type { Line } from "./types";

/** Something drawn on a page, in points from the page's top-left corner, y growing downward. */
export type PageItem =
  /** A laid-out line whose top is at y; its baseline is at y + line.baseline. */
  | { kind: "line"; x: number; y: number; line: Line }
  | { kind: "rect"; x: number; y: number; width: number; height: number; color: string }
  | { kind: "stroke"; x1: number; y1: number; x2: number; y2: number; width: number; color: string }
  /** Where a heading starts, for the PDF's bookmarks. */
  | { kind: "bookmark"; level: number; title: string; x: number; y: number };

export interface Page {
  items: PageItem[];
}

export interface Row {
  height: number;
  /** Draws the row with its top-left corner at (x, y). */
  draw(x: number, y: number): PageItem[];
  /** Splits off a first part no taller than `available`, or returns undefined when none fits. */
  split?(available: number): [Row, Row] | undefined;
}

export interface FlowBlock {
  rows: Row[];
  /** Left edge of the block, in points from the page's left edge. */
  x: number;
  spaceBefore: number;
  spaceAfter: number;
  /** Keep this block on the same page as the start of the next one, as headings are. */
  keepWithNext?: boolean;
  /** Fewest rows to leave on either side of a page break inside the block. */
  minRowsAtBreak?: number;
  /** A row drawn again at the top of every further page the block continues on. */
  repeat?: Row;
}

export interface PageFrame {
  /** Top and bottom of the text area, in points from the page's top edge. */
  top: number;
  bottom: number;
}

export interface PaginateOptions {
  /** Drop a block's space before when it starts a page. */
  suppressSpaceBeforeAtTop: boolean;
}

const EPSILON = 1e-6;

export function paginate(blocks: readonly FlowBlock[], frame: PageFrame, options: PaginateOptions): Page[] {
  const pages: Page[] = [{ items: [] }];
  let y = frame.top;
  const page = () => pages.at(-1)!;
  const atTop = () => Math.abs(y - frame.top) < EPSILON;
  const newPage = () => {
    pages.push({ items: [] });
    y = frame.top;
  };
  const room = () => frame.bottom - y;
  const spaceBefore = (block: FlowBlock) => (atTop() && options.suppressSpaceBeforeAtTop ? 0 : block.spaceBefore);
  const place = (row: Row, x: number) => {
    page().items.push(...row.draw(x, y));
    y += row.height;
  };
  /** Height of the part of a block that must start on the same page: its first rows up to the minimum. */
  const startHeight = (block: FlowBlock) => {
    const count = Math.min(block.minRowsAtBreak ?? 1, block.rows.length);
    return block.rows.slice(0, count).reduce((sum, row) => sum + row.height, 0);
  };

  blocks.forEach((block, index) => {
    if (block.rows.length === 0) return;
    if (!atTop() && y > frame.bottom + EPSILON) newPage();

    // A heading moves to the next page when it and the start of the following block don't fit.
    const next = blocks[index + 1];
    if (block.keepWithNext && next && next.rows.length > 0 && !atTop()) {
      const whole = block.rows.reduce((sum, row) => sum + row.height, 0);
      if (spaceBefore(block) + whole + block.spaceAfter + next.spaceBefore + startHeight(next) > room() + EPSILON) newPage();
    }

    const minimum = block.minRowsAtBreak ?? 1;
    // Orphan control: a block whose first rows don't fit starts on the next page.
    if (!atTop() && spaceBefore(block) + startHeight(block) > room() + EPSILON && !block.rows[0]!.split) newPage();
    y += spaceBefore(block);

    const queue = [...block.rows];
    let continued = false;
    let placedAny = false;
    while (queue.length > 0) {
      if (continued && block.repeat) place(block.repeat, block.x);
      continued = false;

      // How many whole rows fit on this page.
      let fit = 0;
      let used = 0;
      while (fit < queue.length && used + queue[fit]!.height <= room() + EPSILON) used += queue[fit++]!.height;

      if (fit === queue.length) {
        for (const row of queue) place(row, block.x);
        break;
      }

      // Widow control: move rows to the next page so the remainder there isn't too short. When that
      // would leave too few rows here, a block that hasn't started yet moves to the next page whole.
      const remaining = queue.length - fit;
      if (remaining < minimum) {
        if (fit - (minimum - remaining) >= minimum) fit -= minimum - remaining;
        else if (!placedAny && !atTop()) fit = 0;
      }

      for (const row of queue.splice(0, fit)) place(row, block.x);
      if (fit > 0) placedAny = true;

      const head = queue[0]!;
      const parts = head.split?.(room());
      if (parts) {
        place(parts[0], block.x);
        queue[0] = parts[1];
        placedAny = true;
      } else if (fit === 0 && atTop()) {
        // A row taller than a whole page goes on its own page and overflows it.
        place(queue.shift()!, block.x);
        placedAny = true;
        if (queue.length === 0) break;
      }
      newPage();
      // The repeated row only belongs on pages after one that already holds part of the block.
      continued = placedAny;
    }
    y += block.spaceAfter;
  });
  return pages;
}
