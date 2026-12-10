/**
 * What the reader folded on a timeline, as its layout reads it (out of
 * timeline.ts): the activities of a story map, whose columns close into one
 * narrow band (T416), and the lanes of its stories, each into a narrow strip
 * (T400). Folds are the reader's own: on paper, none.
 */
import { type ActivitySpan, activitySpans, holds } from "../activities.ts";
import type { Board } from "../workspace.ts";
import type { Seen } from "./scene.ts";
import { type StepColumns, stepColumns } from "./step-columns.ts";

/**
 * The steps as the reader sees them (T416): the activities they folded, whose columns
 * close into one narrow band and lay no card. `reader` is false on paper, where none folds.
 */
export interface Folds {
  steps: StepColumns;
  /** Every activity, left to right; `ids` those the reader folded, undefined on paper. */
  spans: ActivitySpan[];
  ids: ReadonlySet<string> | undefined;
  hidden(col: number): boolean;
  /** The lanes of stories the reader folded (T400). */
  lanes: ReadonlySet<string>;
  /** The version the reader has in focus (S503). */
  focus: string | undefined;
}

const NONE: ReadonlySet<string> = new Set();

/** How tall a folded lane is: its name and its count, on one line. */
export const FOLDED_LANE_H = 32;

export function foldsOf(board: Board, seen?: Seen): Folds {
  const ids = typeof seen === "object" ? seen.folded : undefined;
  const spans = activitySpans(board);
  const shut = ids ? spans.filter((span) => ids.has(span.id)) : [];
  const hidden = (col: number) => shut.some((span) => holds(span, col));
  // One space of ids: a lane folded is in it as an activity is.
  const focus = typeof seen === "object" ? seen.focus : undefined;
  return { steps: stepColumns(shut), spans, ids, hidden, lanes: ids ?? NONE, focus };
}
