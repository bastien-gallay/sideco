/**
 * The gestures a story map answers on its own (T426): a story taken up or down
 * through its lanes (T363), an activity carried left or right with its steps
 * (T416). One entry, so the page asks once, and a third gesture lands here.
 */
import { activityDrop, activityKeyMove, isActivity } from "./activity-moves.ts";
import type { Command } from "./commands.ts";
import type { Target } from "./layout/index.ts";
import { inStoryLanes, storyKeyMove } from "./story-moves.ts";
import type { Board, Element } from "./workspace.ts";

/** The story map's answer: undefined when the gesture is not its own; `command` undefined when it asks for nothing. */
export type StoryAnswer = { command: Command | undefined } | undefined;

/** Shift and an arrow on a card of a story map. */
export function storyMapKey(
  board: Board,
  el: Element,
  direction: "left" | "right" | "up" | "down",
): StoryAnswer {
  if ((direction === "up" || direction === "down") && inStoryLanes(board, el))
    return { command: storyKeyMove(board, el, direction) };
  if ((direction === "left" || direction === "right") && isActivity(board, el))
    return { command: activityKeyMove(board, el, direction) };
  return undefined;
}

/** A card of a story map let go: an activity lands before or after the activity it is let go on, never in its middle. */
export function storyMapDrop(board: Board, el: Element, target: Target): StoryAnswer {
  if (!isActivity(board, el)) return undefined;
  return { command: target.kind === "cell" ? activityDrop(board, el, target.col) : undefined };
}
