/**
 * A run of columns moved in one gesture (T416), read back from the journal
 * (T425): it keeps one ColumnMoved per column, and the reading gathers them.
 */
import type { Recorded } from "./events.ts";

/** Columns `from` to `last`, moved to start at `to`. */
export interface ColumnRun {
  from: number;
  last: number;
  to: number;
}

type Moved = Extract<Recorded, { event: "ColumnMoved" }>;

const moved = (e: Recorded | undefined): e is Moved => e?.event === "ColumnMoved";
const joinedMove = (e: Recorded | undefined): boolean => moved(e) && e.joined === true;

/**
 * The run as `move-col` wrote it: to the left, each column one by one to its place;
 * to the right, the run's first column each time, to past where the run ends.
 */
export function columnRun(moves: readonly Pick<Moved, "from" | "to">[]): ColumnRun | undefined {
  const [first] = moves;
  const n = moves.length;
  if (!first || n < 2) return undefined;
  const last = first.from + n - 1;
  if (moves.every((m) => m.from === first.from && m.to === first.to))
    return { from: first.from, last, to: first.to - n + 1 };
  if (moves.every((m, i) => m.from === first.from + i && m.to === first.to + i))
    return { from: first.from, last, to: first.to };
  return undefined;
}

/** The run that the event at `i` belongs to, with the moves of its gesture before and after it. */
export function columnRunAt(events: readonly Recorded[], i: number): ColumnRun | undefined {
  const here = events[i];
  if (!moved(here)) return undefined;
  const moves: Moved[] = [here];
  for (let k = i; joinedMove(events[k]); k--) {
    const before = events[k - 1];
    if (!moved(before)) break;
    moves.unshift(before);
  }
  for (let k = i + 1; ; k++) {
    const after = events[k];
    if (!moved(after) || !after.joined) break;
    moves.push(after);
  }
  return columnRun(moves);
}

/** Whether the event at `i` is a move of a run that goes on after it: the run is told once, at its end. */
export const passedInRun = (events: readonly Recorded[], i: number): boolean =>
  joinedMove(events[i + 1]) && columnRunAt(events, i) !== undefined;
