/**
 * Where a card is, in words, for a screen reader (view.ts `cardPlace`): a story of a
 * story map drawn in lanes says its lane instead of its row, and its rank among the
 * stories of that lane in its step (T363), as a kanban's card says its lane.
 */
import type { Locale } from "../domain/i18n.ts";
import type { Band } from "../domain/layout/index.ts";
import { laneCellOf, laneOfStory, storyLaneName } from "../domain/story-lanes.ts";
import { inStoryLanes } from "../domain/story-moves.ts";
import { type Board, findElement } from "../domain/workspace.ts";
import { MESSAGES } from "./messages.ts";
import { cardPlace } from "./view.ts";

export function placeSaid(
  board: Board,
  bands: readonly Band[],
  id: string,
  locale: Locale,
): string | undefined {
  const el = findElement(board, id);
  if (!el || el.col === undefined || !inStoryLanes(board, el)) return cardPlace(board, bands, id, locale);
  const lane = laneOfStory(board, el) ?? "";
  const cell = laneCellOf(board, el, lane);
  const rank: [number, number] | undefined =
    cell.length > 1 ? [cell.indexOf(el) + 1, cell.length] : undefined;
  return MESSAGES[locale].storyCell(el.col, storyLaneName(board, lane, locale), rank);
}
