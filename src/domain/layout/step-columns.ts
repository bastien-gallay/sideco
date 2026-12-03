/**
 * The steps of a timeline across the page: where each column stands and how wide
 * it is, after the margin that names the rows. Taken out of timeline.ts (T416,
 * tidy) so that columns need not all be as wide.
 */

export const COL_W = 176;
export const HEADER_W = 136;

export interface StepColumns {
  /** The left edge of a column; past the last, where the next would start. */
  x(col: number): number;
  w(col: number): number;
  /** The column under `x`: 0 or less in the margin, past the last beyond it. */
  at(x: number): number;
  /** The column whose left edge is nearest to `x`: a column inserted there takes that number. */
  edge(x: number): number;
  /** From the left of the board to the right of `columns` columns. */
  width(columns: number): number;
}

/** Every step as wide as the next. */
export function stepColumns(): StepColumns {
  return {
    x: (col) => HEADER_W + (col - 1) * COL_W,
    w: () => COL_W,
    at: (x) => Math.floor((x - HEADER_W) / COL_W) + 1,
    edge: (x) => Math.max(1, Math.round((x - HEADER_W) / COL_W) + 1),
    width: (columns) => HEADER_W + columns * COL_W,
  };
}
