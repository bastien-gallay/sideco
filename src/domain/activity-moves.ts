/**
 * An activity of a story map moved with its steps and their stories (T416): by
 * Shift and ← or →, past the whole activity beside it, or let go among another
 * activity's columns, before or after that one, by the side it came from. Never
 * into the middle of another, which would cut both. Each is one `move-column`
 * of the activity's run of columns. The steps of no activity, before the first,
 * stay first.
 */
import { type ActivitySpan, activityKind, activitySpans, foldsActivities, holds } from "./activities.ts";
import type { Command } from "./commands.ts";
import { type Board, type Element, findElement } from "./workspace.ts";

/** Whether the card is an activity of a story map: what moves its columns along. */
export const isActivity = (board: Board, el: Pick<Element, "type">): boolean =>
  foldsActivities(board) && activityKind(board) === el.type;

/** The activity's run put to start at `to`. */
function moved(board: Board, own: ActivitySpan, to: number): Command | undefined {
  if (to === own.from) return undefined;
  return { kind: "move-column", board: board.id, from: own.from, count: own.to - own.from + 1, to };
}

/** The activity's run, and the others, left to right. */
function spansOf(board: Board, el: Element): { spans: ActivitySpan[]; at: number } {
  const spans = activitySpans(board);
  return { spans, at: spans.findIndex((s) => s.id === el.id) };
}

/** Past the next activity on that side, whole: after it to the right, before it to the left. */
function pastSpan(board: Board, own: ActivitySpan, other: ActivitySpan): Command | undefined {
  return moved(board, own, other.from > own.from ? other.to - (own.to - own.from) : other.from);
}

export function activityKeyMove(board: Board, el: Element, direction: "left" | "right"): Command | undefined {
  const { spans, at } = spansOf(board, el);
  const own = spans[at];
  const other = spans[at + (direction === "right" ? 1 : -1)];
  return own && other ? pastSpan(board, own, other) : undefined;
}

/** Let go in column `col`: past the activity that owns it; in its own, or among the steps of none, nowhere. */
export function activityDrop(board: Board, el: Element, col: number): Command | undefined {
  const spans = activitySpans(board);
  const own = spans.find((s) => s.id === el.id);
  const other = spans.find((s) => holds(s, col));
  return own && other && other !== own ? pastSpan(board, own, other) : undefined;
}

/**
 * A column of a timeline dragged by its heading, let go to take the number `to`; undefined where it stays. The first
 * column of an activity carries the whole activity, as Shift and an arrow do from its card (T524).
 */
export function columnMove(board: Board, from: number, to: number | undefined): Command | undefined {
  if (to === undefined) return undefined;
  const own = foldsActivities(board) ? activitySpans(board).find((s) => s.from === from) : undefined;
  const el = own && findElement(board, own.id);
  if (el) return activityDrop(board, el, to);
  return { kind: "move-column", board: board.id, from, to };
}
