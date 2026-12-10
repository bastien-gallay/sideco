/**
 * The columns the reader folded (S307): a column of a kanban or of a retro
 * folds into a narrow band, its name upright with its count, and a click opens
 * it again. The fold is the reader's own, kept in this browser board by board
 * as the panels' is: the journal and Claude know nothing of it. The layout
 * draws the band and its button (`data-fold`); this module keeps which
 * columns are folded and answers the click, Enter and Space on that button.
 * A story map's version in focus (S503) is a fold too: kept beside them with the
 * folds it found, given back as they were once it leaves focus (`data-focus`).
 */

import type { View } from "../domain/layout/index.ts";
import { pilesOpenFor } from "../domain/layout/piles.ts";
import { focusFolds } from "../domain/version-focus.ts";
import type { Board, Element } from "../domain/workspace.ts";
import { foldsWith, stillFolded, toggled } from "./fold-rules.ts";
import { mountHeadButton } from "./head-button.ts";
import { keptByFilter } from "./label-filter.ts";
import { windowed } from "./lane-scroll.ts";
import { changed, shown, state } from "./store.ts";

const KEY = "sideco.lanes-folded";

/** What is kept where the browser keeps nothing: a private window, storage blocked. It lasts as long as the page. */
let unkept: Record<string, string[]> | undefined;

/** The lanes folded, by board, read anew each time: another tab of this browser may have folded one. */
function read(): Record<string, string[]> {
  if (unkept) return unkept;
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return typeof kept === "object" && kept !== null ? (kept as Record<string, string[]>) : {};
  } catch {
    unkept = {};
    return unkept;
  }
}

function keep(board: string, lanes: string[]): void {
  const all = read();
  if (lanes.length > 0) all[board] = lanes;
  else delete all[board];
  try {
    if (!unkept) localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    unkept = all;
  }
}

export const foldedOn = (board: string): string[] => {
  const lanes = read()[board];
  return Array.isArray(lanes) ? lanes.filter((lane) => typeof lane === "string") : [];
};

/** Where a board's version in focus is kept, beside the folds: the version, then the folds it found (S503). */
const focusKey = (board: string): string => `${board} focus`;

/** The version of the board in focus, if one is. */
export const focusOn = (board: string): string | undefined => foldedOn(focusKey(board))[0];

/**
 * Puts the version in focus: the other versions and the activities with none of its stories fold, the folds found
 * kept. The version in focus again gives them back; another version takes the focus, the same folds still kept.
 */
export function toggleFocus(board: Board, lane: string): void {
  const [was, ...before] = foldedOn(focusKey(board.id));
  const leaving = was === lane;
  const folds = leaving ? before : focusFolds(board, lane);
  keep(focusKey(board.id), leaving ? [] : [lane, ...(was === undefined ? foldedOn(board.id) : before)]);
  // The card chosen in what folds is put away, as a fold does.
  if (state.selected && foldsWith(board, state.selected).some((fold) => fold && folds.includes(fold)))
    state.selected = null;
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
  return windowed(board, { span, folded: new Set(lanes), colours, opened, focus: focusOn(board.id) }, atWork);
}

/** Folds the lane, or opens it folded. Folding the column of the card chosen lets the card go: it is put away. */
export function toggleLane(board: Board, lane: string): void {
  const lanes = foldedOn(board.id);
  const folding = !lanes.includes(lane);
  if (folding && state.selected && foldsWith(board, state.selected).includes(lane)) state.selected = null;
  keep(board.id, toggled(lanes, lane));
  changed();
}

/** Folds the lane, or opens it, and keeps the keyboard on its fold, once drawn again two paintings later (T352). */
export function foldLane(board: Board, lane: string): void {
  const fold = document.querySelector<SVGElement>(`.lane-fold[data-fold="${CSS.escape(lane)}"]`);
  if (!fold) return;
  // A card of the column holding the keyboard would keep it open: the keyboard goes to the fold first.
  fold.focus({ preventScroll: true });
  toggleLane(board, lane);
  requestAnimationFrame(() =>
    requestAnimationFrame(() =>
      document.querySelector<SVGElement>(`.lane-fold[data-fold="${CSS.escape(lane)}"]`)?.focus(),
    ),
  );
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
  mountHeadButton(root, "data-focus", (lane, byKey) => {
    const on = board();
    if (!on) return false;
    toggleFocus(on, lane);
    // Pressed by a key, the button drawn again keeps the keyboard, two paintings later.
    if (byKey) requestAnimationFrame(() => requestAnimationFrame(() => focusButton(lane)?.focus()));
    return true;
  });
}

/** The button of a version in focus, as drawn now. */
export const focusButton = (lane: string): SVGElement | null =>
  document.querySelector<SVGElement>(`.lane-focus[data-focus="${CSS.escape(lane)}"]`);
