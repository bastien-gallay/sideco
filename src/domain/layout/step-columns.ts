/**
 * The steps of a timeline across the page: where each column stands and how wide
 * it is, after the margin that names the rows. Taken out of timeline.ts (T416,
 * tidy) so that columns need not all be as wide: a run of columns folded by the
 * reader, as an activity of a story map with its steps (T416), is one narrow
 * column, its first; the others of it take no room.
 */

export const COL_W = 176;
export const HEADER_W = 136;
/** A folded run: wide enough for its button, its count and its name upright, as a folded lane of a kanban. */
export const FOLD_W = 44;

/** Columns `from` to `to`, both in. */
export interface Run {
  from: number;
  to: number;
}

export interface StepColumns {
  /** The left edge of a column; past the last, where the next would start. */
  x(col: number): number;
  w(col: number): number;
  /** The column under `x`: 0 or less in the margin, past the last beyond it; in a folded run, its first. */
  at(x: number): number;
  /** The column whose left edge is nearest to `x`: a column inserted there takes that number; never inside a fold. */
  edge(x: number): number;
  /** From the left of the board to the right of `columns` columns. */
  width(columns: number): number;
}

export function stepColumns(folded: readonly Run[] = []): StepColumns {
  // Nothing folded, every step as wide as the next.
  if (folded.length === 0)
    return {
      x: (col) => HEADER_W + (col - 1) * COL_W,
      w: () => COL_W,
      at: (x) => Math.floor((x - HEADER_W) / COL_W) + 1,
      edge: (x) => Math.max(1, Math.round((x - HEADER_W) / COL_W) + 1),
      width: (columns) => HEADER_W + columns * COL_W,
    };
  const w = (col: number): number => {
    const run = folded.find((r) => r.from <= col && col <= r.to);
    return run === undefined ? COL_W : col === run.from ? FOLD_W : 0;
  };
  // The left edge of each column, summed once, as far as one is asked for.
  const lefts = [HEADER_W, HEADER_W];
  const x = (col: number): number => {
    while (lefts.length <= col) lefts.push((lefts.at(-1) ?? HEADER_W) + w(lefts.length - 1));
    return lefts[Math.max(1, col)] ?? HEADER_W;
  };
  const at = (px: number): number => {
    if (px < HEADER_W) return Math.floor((px - HEADER_W) / COL_W) + 1;
    let col = 1;
    while (px >= x(col + 1)) col++;
    return col;
  };
  const edge = (px: number): number => {
    const here = Math.max(1, at(px));
    // The next edge on the page: past the columns of a fold that take no room.
    let next = here + 1;
    while (w(next) === 0) next++;
    return Math.abs(px - x(here)) < Math.abs(px - x(next)) ? here : next;
  };
  return { x, w, at, edge, width: (columns) => x(columns + 1) };
}
