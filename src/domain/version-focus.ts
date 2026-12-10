/**
 * A version of a story map in focus (S503, T655): to see what it holds, and its gaps, the other versions fold, To
 * sort among them, and so does every activity that holds no story of it. A rule of the reader's view: the page keeps
 * the folds (lane-fold.ts), never the journal.
 */
import { activitySpans, holds } from "./activities.ts";
import type { Board } from "./model.ts";
import { storiesInLane, storyLanes } from "./story-lanes.ts";

/** What folds for `lane` in focus: the other versions, then the activities that hold none of its stories. */
export function focusFolds(board: Board, lane: string): string[] {
  const stories = storiesInLane(board, lane);
  const others = storyLanes(board).filter((other) => other !== lane);
  const empty = activitySpans(board).filter((span) => !stories.some((story) => holds(span, story.col)));
  return [...others, ...empty.map((span) => span.id)];
}
