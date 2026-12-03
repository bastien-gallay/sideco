/**
 * The columns of a timeline, numbered from 1: the last one in use, and the
 * number a column takes when another moves past it.
 */
import type { Board } from "./workspace.ts";

/** The number a column carries once the column `from` has moved to `to`: the ones it passes close the gap. */
export function columnAfterMove(col: number, from: number, to: number): number {
  if (col === from) return to;
  if (from < to && col > from && col <= to) return col - 1;
  if (to < from && col >= to && col < from) return col + 1;
  return col;
}

/** The highest column in use; 0 on an empty board, since columns are numbered from 1. */
export function lastColumn(board: Board): number {
  return board.elements.reduce((max, e) => Math.max(max, e.col), 0);
}

/**
 * The single moves that take the run of `count` columns from `from` to start at `to`, in its order (T416):
 * leftwards, each in turn to its place; rightwards, the first of the run, again and again, to the run's last place.
 */
export function runMoves(from: number, count: number, to: number): { from: number; to: number }[] {
  if (to <= from) return Array.from({ length: count }, (_, i) => ({ from: from + i, to: to + i }));
  return Array.from({ length: count }, () => ({ from, to: to + count - 1 }));
}
