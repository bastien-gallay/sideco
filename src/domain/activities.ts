/**
 * The activities of a story map and the columns each owns (T370, decided by
 * Bastien in N246 on S34): an activity owns the columns from its own to the one
 * before the next activity's, the last one to the board's last column. No link
 * says it: its steps are the columns it owns, so they always follow one another.
 * A column before the first activity is none's; of two activities in one
 * column, the first in the board owns it.
 */
import { lastColumn } from "./columns.ts";
import { findFormat } from "./formats.ts";
import type { Board } from "./model.ts";

/** The kind of card a board's activities are: the first of its workshop's backbone; none without one. */
export const activityKind = (board: Board): string | undefined => findFormat(board.format)?.backbone?.[0];

/** Whether a story map's activities move and fold with their steps (T416). */
export const foldsActivities = (board: Board): boolean =>
  findFormat(board.format)?.sliced !== undefined && activityKind(board) !== undefined;

/** Whether the run of columns holds column `col`. */
export const holds = (span: { from: number; to: number }, col: number): boolean =>
  span.from <= col && col <= span.to;

export interface ActivitySpan {
  id: string;
  label: string;
  /** Its first column and its last, both owned. */
  from: number;
  to: number;
}

/**
 * The activities of a board, left to right, each with the columns it owns, the last
 * up to `last`; none on a board without. `kind` is the activities' card type, the
 * first of its workshop's backbone by default.
 */
export function activitySpans(
  board: Board,
  kind = activityKind(board),
  last = lastColumn(board),
): ActivitySpan[] {
  if (!kind) return [];
  const owners: { col: number; id: string; label: string }[] = [];
  for (const e of board.elements)
    if (e.type === kind && !owners.some((o) => o.col === e.col))
      owners.push({ col: e.col, id: e.id, label: e.label });
  owners.sort((a, b) => a.col - b.col);
  return owners.map(({ col, id, label }, i) => ({
    id,
    label,
    from: col,
    to: (owners[i + 1]?.col ?? last + 1) - 1,
  }));
}
