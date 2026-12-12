import { describe, expect, it } from "vitest";
import { paginate, type FlowBlock, type Page, type Row } from "../src/typeset/paginate";

/** A row that draws a rectangle labelled with its name, so tests can see where it landed. */
const row = (name: string, height = 10): Row => ({ height, draw: (x, y) => [{ kind: "rect", x, y, width: 1, height, color: name }] });
const rows = (prefix: string, count: number, height = 10) => Array.from({ length: count }, (_, index) => row(`${prefix}${index + 1}`, height));
const block = (blockRows: Row[], extra: Partial<FlowBlock> = {}): FlowBlock => ({ rows: blockRows, x: 0, spaceBefore: 0, spaceAfter: 0, ...extra });

const frame = { top: 0, bottom: 100 };
const run = (blocks: FlowBlock[], suppressSpaceBeforeAtTop = true) => paginate(blocks, frame, { suppressSpaceBeforeAtTop });
/** Each page's row names, and their tops. */
const names = (pages: Page[]) => pages.map((page) => page.items.map((item) => (item.kind === "rect" ? item.color : "?")));
const tops = (page: Page) => page.items.map((item) => (item.kind === "rect" ? item.y : NaN));

describe("paginate", () => {
  it("fills pages row by row", () => {
    expect(names(run([block([row("a", 40)]), block([row("b", 40)]), block([row("c", 40)])]))).toEqual([["a", "b"], ["c"]]);
  });

  it("adds space before and after, and drops the space before at the top of a page", () => {
    const pages = run([block([row("a", 50)], { spaceBefore: 20, spaceAfter: 5 }), block([row("b", 40)], { spaceBefore: 20 })]);
    expect(tops(pages[0]!)).toEqual([0]);
    expect(names(pages)).toEqual([["a"], ["b"]]);
    expect(tops(run([block([row("a")], { spaceBefore: 20 })], false)[0]!)).toEqual([20]);
  });

  it("keeps two lines of a paragraph at the bottom of a page, or moves it on (orphan control)", () => {
    const pages = run([block([row("x", 85)]), block(rows("p", 5), { minRowsAtBreak: 2 })]);
    expect(names(pages)).toEqual([["x"], ["p1", "p2", "p3", "p4", "p5"]]);
  });

  it("keeps two lines of a paragraph at the top of the next page (widow control)", () => {
    const pages = run([block([row("x", 60)]), block(rows("p", 5), { minRowsAtBreak: 2 })]);
    expect(names(pages)).toEqual([["x", "p1", "p2", "p3"], ["p4", "p5"]]);
  });

  it("moves a three-line paragraph whole when it can't leave two lines on each side", () => {
    const pages = run([block([row("x", 80)]), block(rows("p", 3), { minRowsAtBreak: 2 })]);
    expect(names(pages)).toEqual([["x"], ["p1", "p2", "p3"]]);
  });

  it("keeps a heading with the start of the next block", () => {
    const pages = run([block([row("x", 75)]), block([row("h")], { keepWithNext: true }), block(rows("p", 4), { minRowsAtBreak: 2 })]);
    expect(names(pages)).toEqual([["x"], ["h", "p1", "p2", "p3", "p4"]]);
  });

  it("splits a row that can split, such as a code box, across pages", () => {
    const splittable = (height: number, name: string): Row => ({
      ...row(name, height),
      split: (available) => (available < 10 ? undefined : [row(`${name}-a`, Math.floor(available)), splittable(height - Math.floor(available), `${name}-b`)]),
    });
    // 70 of 150 points fit below "x"; the remaining 80 fit whole on the next page.
    expect(names(run([block([row("x", 30)]), block([splittable(150, "code")])]))).toEqual([["x", "code-a"], ["code-b"]]);
    // A box taller than a page splits again.
    expect(names(run([block([row("x", 30)]), block([splittable(250, "code")])]))).toEqual([["x", "code-a"], ["code-b-a"], ["code-b-b"]]);
  });

  it("repeats a table's header row at the top of every page the table continues on", () => {
    const header = row("head");
    const pages = run([block([header, ...rows("r", 15)], { repeat: header })]);
    expect(names(pages)[1]![0]).toBe("head");
    expect(names(pages)).toHaveLength(2);
    expect(names(pages)[1]).toHaveLength(7);
  });

  it("doesn't repeat the header when the whole table moves to the next page", () => {
    const header = row("head");
    const pages = run([block([row("x", 95)]), block([header, ...rows("r", 2)], { repeat: header, minRowsAtBreak: 2 })]);
    expect(names(pages)).toEqual([["x"], ["head", "r1", "r2"]]);
  });

  it("puts a row taller than a page on its own page", () => {
    const pages = run([block([row("small")]), block([row("tall", 300)]), block([row("after")])]);
    expect(names(pages)).toEqual([["small"], ["tall"], ["after"]]);
  });

  it("starts a new page when the space after a block runs past the bottom", () => {
    expect(names(run([block([row("a", 95)], { spaceAfter: 10 }), block([row("b", 2)])]))).toEqual([["a"], ["b"]]);
  });
});
