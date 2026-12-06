/**
 * How far a story map has come (T523, T534): of the stories a lane or an activity
 * holds, how many are done, out of all, as a story says its tasks: « 5 faites
 * / 8 ». Only stories count: activities and steps are no work to finish.
 */
import { type ActivitySpan, holds } from "../activities.ts";
import type { Format } from "../formats.ts";
import { type Locale, WORDS } from "../i18n.ts";
import { laneOfStory } from "../story-lanes.ts";
import type { Board, Element } from "../workspace.ts";

/** The room under an activity's card where its tally is written. */
export const TALLY_H = 16;

/** Whether a story map has a story to count: without one, nothing is said, and no room is taken. */
export const tallies = (board: Board, format: Format): boolean =>
  format.sliced !== undefined && board.elements.some((e) => e.type === format.sliced);

/** The stories `within` keeps, said as done out of all; nothing when there are none. */
function tally(
  board: Board,
  format: Format,
  within: (e: Element) => boolean,
  locale: Locale,
): string | undefined {
  const stories = board.elements.filter((e) => e.type === format.sliced && within(e));
  if (stories.length === 0) return undefined;
  return WORDS[locale].doneOfAll(stories.filter((e) => e.done === true).length, stories.length);
}

/** A lane's tally, as its band carries it. */
export const laneTally = (board: Board, format: Format, lane: string, locale: Locale) =>
  said(tally(board, format, (e) => laneOfStory(board, e) === lane, locale));

/** An activity's tally: the stories under the columns it owns. */
export const spanTally = (board: Board, format: Format, span: ActivitySpan, locale: Locale) =>
  said(tally(board, format, (e) => holds(span, e.col), locale));

const said = (text: string | undefined): { tally?: string } => (text === undefined ? {} : { tally: text });
