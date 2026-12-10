/**
 * The columns the reader folded (S307): a column of a kanban or of a retro
 * folds into a narrow band, its name upright with its count, and a click opens
 * it again. The fold is the reader's own, kept in this browser board by board
 * as the panels' is: the journal and Claude know nothing of it. The layout
 * draws the band and its button (`data-fold`); this module keeps which
 * columns are folded and answers the click, Enter and Space on that button.
 * A story map's version in focus (S503) is a fold too: kept beside them with the
 * folds it found, given back as they were once it leaves focus (`data-version-focus`).
 */

import type { View } from "../domain/layout/index.ts";
import { pilesOpenFor } from "../domain/layout/piles.ts";
import { storyLanes } from "../domain/story-lanes.ts";
import { focusFolds } from "../domain/version-focus.ts";
import type { Board, Element } from "../domain/workspace.ts";
import { foldsWith, stillFolded, toggled } from "./fold-rules.ts";
import { mountHeadButton } from "./head-button.ts";
import { keptByFilter } from "./label-filter.ts";
import { windowed } from "./lane-scroll.ts";
import { changed, shown, state } from "./store.ts";

const KEY = "sideco.lanes-folded";
/** Where a board's version in focus is kept, beside the folds (S503): the version, and the folds it found. */
const FOCUS_KEY = "sideco.lane-focus";

interface Focus {
  lane: string;
  before: string[];
}

/** What is kept where the browser keeps nothing, by key: a private window, storage blocked. It lasts as long as the page. */
const unkept = new Map<string, Record<string, unknown>>();

/** What is kept under `key`, by board, read anew each time: another tab of this browser may have changed it. */
function read(key = KEY): Record<string, unknown> {
  const kept = unkept.get(key);
  if (kept) return kept;
  try {
    const all: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    return typeof all === "object" && all !== null ? (all as Record<string, unknown>) : {};
  } catch {
    const none = {};
    unkept.set(key, none);
    return none;
  }
}

/** Keeps `value` for the board under `key`; nothing, or an empty list, forgets it. */
function keep(board: string, value: unknown, key = KEY): void {
  const all = read(key);
  if (value === undefined || (Array.isArray(value) && value.length === 0)) delete all[board];
  else all[board] = value;
  try {
    if (!unkept.has(key)) localStorage.setItem(key, JSON.stringify(all));
  } catch {
    unkept.set(key, all);
  }
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

export const foldedOn = (board: string): string[] => strings(read()[board]);

/**
 * The version of the board in focus, and the folds it found; none out of focus. A version gone, or no longer drawn as
 * a band, is out of focus: forgotten, the folds left as they are, so no stale focus outlives it.
 */
function focusOn(board: Board): Focus | undefined {
  const kept = read(FOCUS_KEY)[board.id] as Partial<Focus> | undefined;
  if (typeof kept?.lane !== "string") return undefined;
  if (storyLanes(board).includes(kept.lane)) return { lane: kept.lane, before: strings(kept.before) };
  keep(board.id, undefined, FOCUS_KEY);
  return undefined;
}

/** The card chosen lets go when what it is in folds among `folds`: it is put away. */
function letGoIn(board: Board, folds: readonly string[]): void {
  if (
    state.selected &&
    foldsWith(board, state.selected).some((fold) => fold !== undefined && folds.includes(fold))
  )
    state.selected = null;
}

/**
 * Puts the version in focus: the other versions and the activities with none of its stories fold, the folds found
 * kept. The version in focus again gives them back; another version takes the focus, the same folds still kept.
 */
export function toggleFocus(board: Board, lane: string): void {
  const was = focusOn(board);
  const leaving = was !== undefined && was.lane === lane;
  const folds = leaving ? was.before : focusFolds(board, lane);
  keep(board.id, leaving ? undefined : { lane, before: was?.before ?? foldedOn(board.id) }, FOCUS_KEY);
  letGoIn(board, folds);
  keep(board.id, folds);
  changed();
}

/** Whether a card of the board is drawn: not hidden by the label filter, nor in a folded column (T354). */
export function drawnOn(board: string): (el: Element) => boolean {
  const folded = new Set(foldedOn(board));
  return (el) => keptByFilter(el) && !folded.has(el.lane ?? "");
}

/**
 * What the page gives the layout of `board`: its width on screen and the lanes
 * folded. A card chosen in a folded column opens it, and so does the card that
 * holds the keyboard, moved there by its keys: what the reader works on is in
 * sight.
 */
export function seen(board: Board | undefined, span: number | undefined): View {
  const colours = shown().colours;
  if (!board) return { span, colours };
  const folded = foldedOn(board.id);
  const held = document.activeElement?.closest<SVGGElement>("g.card")?.dataset.id;
  // The cards the reader works on: what they are in opens, a lane as a pile (T459).
  const atWork = [state.selected, held];
  const lanes = stillFolded(board, folded, atWork);
  if (lanes !== folded) keep(board.id, lanes);
  const opened = pilesOpenFor(board, atWork);
  return windowed(
    board,
    { span, folded: new Set(lanes), colours, opened, focus: focusOn(board)?.lane },
    atWork,
  );
}

/** Folds the lane, or opens it folded. Folding the column of the card chosen lets the card go: it is put away. */
export function toggleLane(board: Board, lane: string): void {
  const lanes = foldedOn(board.id);
  if (!lanes.includes(lane)) letGoIn(board, [lane]);
  keep(board.id, toggled(lanes, lane));
  changed();
}

/** A heading's button for a lane, by its class and the attribute that carries the lane. */
const buttonOf = (cls: string, attr: string, lane: string): string =>
  `.${cls}[${attr}="${CSS.escape(lane)}"]`;

/** Gives the keyboard back to a heading's button once it is drawn again, two paintings later (T352); not drawn, to the next one named. */
function refocus(...selectors: string[]): void {
  requestAnimationFrame(() =>
    requestAnimationFrame(() =>
      selectors
        .map((at) => document.querySelector<SVGElement>(at))
        .find(Boolean)
        ?.focus(),
    ),
  );
}

/** Folds the lane, or opens it, and keeps the keyboard on its fold (T352). */
export function foldLane(board: Board, lane: string): void {
  const at = buttonOf("lane-fold", "data-fold", lane);
  const fold = document.querySelector<SVGElement>(at);
  if (!fold) return;
  // A card of the column holding the keyboard would keep it open: the keyboard goes to the fold first.
  fold.focus({ preventScroll: true });
  toggleLane(board, lane);
  refocus(at);
}

/**
 * Answers the fold buttons drawn in `root`, for the board on screen: live or in
 * the past, a fold changes what the reader sees, not the board. The button
 * redrawn keeps the keyboard.
 */
export function mountLaneFold(root: SVGSVGElement, board: () => Board | undefined): void {
  mountHeadButton(root, "data-fold", (lane, byKey) => {
    const on = board();
    if (!on) return false;
    if (byKey) foldLane(on, lane);
    else toggleLane(on, lane);
    return true;
  });
  mountHeadButton(root, "data-version-focus", (lane, byKey) => {
    const on = board();
    if (!on) return false;
    toggleFocus(on, lane);
    // Its version folded again as it was, its chevron takes the keyboard.
    if (byKey)
      refocus(buttonOf("lane-focus", "data-version-focus", lane), buttonOf("lane-fold", "data-fold", lane));
    return true;
  });
}
