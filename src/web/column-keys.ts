/**
 * The leading letters of the board (T339, T353), on a card or a lane's name:
 * - G, then a digit, on a board of columns: the keyboard goes to that column, on its first card, or on its name
 *   when it has none;
 * - C, then Z: the column folds, or opens; then A: every card of it is chosen. On a story map, C then Z
 *   folds the activity of the card, with its steps, or opens it (T416).
 */

import { foldsActivities } from "../domain/activities.ts";
import { findFormat, hasColumns, lanesOf } from "../domain/formats.ts";
import type { Locale } from "../domain/i18n.ts";
import { cardOf } from "./card-key.ts";
import { lead } from "./chords.ts";
import { chooseColumn } from "./chosen-more.ts";
import { foldOf } from "./fold-rules.ts";
import { foldLane } from "./lane-fold.ts";
import { focusCardInView } from "./lane-scroll.ts";
import { locale } from "./locale.ts";
import { currentBoard } from "./store.ts";
import { digitOfKey } from "./tab-keys.ts";

const WORDS: Record<Locale, { column: string; fold: string; choose: string }> = {
  en: { column: "to that column", fold: "fold the column, or open it", choose: "choose the whole column" },
  fr: {
    column: "à cette colonne",
    fold: "replier la colonne, ou l'ouvrir",
    choose: "choisir toute la colonne",
  },
};
const w = WORDS[locale];

const laneHead = (target: EventTarget | null): SVGElement | null =>
  (target as Element | null)?.closest?.<SVGElement>("text.lane-label, .lane-fold") ?? null;

/** Whether the keyboard is on the board: on a card, the name of a lane or its fold. */
export const onBoard = (target: EventTarget | null): boolean =>
  cardOf(target) !== undefined || laneHead(target) !== null;

/** The column the keyboard is in: the card's, or the lane whose name or fold it is on. */
function laneOf(target: EventTarget | null): string | undefined {
  const card = cardOf(target);
  const board = currentBoard();
  if (card) return board ? foldOf(board, card) : undefined;
  const head = laneHead(target);
  return head?.dataset.lane ?? head?.dataset.fold;
}

function toColumn(n: number): void {
  const board = currentBoard();
  const lane = board && hasColumns(findFormat(board.format)) ? lanesOf(board)[n - 1] : undefined;
  if (!board || lane === undefined) return;
  const first = board.elements.find((e) => e.lane === lane);
  if (first) focusCardInView(first.id);
  else document.querySelector<SVGElement>(`text.lane-label[data-lane="${CSS.escape(lane)}"]`)?.focus();
}

/** On a board of columns, as a kanban or a retro. */
const onColumns = (target: EventTarget | null): boolean => {
  const board = currentBoard();
  return onBoard(target) && board !== undefined && hasColumns(findFormat(board.format));
};

// A digit after G goes to its column, even one the board has not.
lead("g", {
  leads: onColumns,
  follow: (event) => {
    const n = digitOfKey(event);
    return n === undefined ? undefined : () => toColumn(n);
  },
  hints: () => [["1–9", w.column]],
});

/** On a story map, whose activities fold with their steps (T416). */
const onStoryMap = (target: EventTarget | null): boolean => {
  const board = currentBoard();
  return onBoard(target) && board !== undefined && foldsActivities(board);
};

lead("c", {
  leads: (target) => onColumns(target) || onStoryMap(target),
  follow: (event) => {
    const key = event.key.toLowerCase();
    if (key === "z")
      return (target) => {
        const board = currentBoard();
        const lane = laneOf(target);
        if (board && lane !== undefined) foldLane(board, lane);
      };
    // Choosing a whole column is a board of columns'.
    if (key === "a" && hasColumns(findFormat(currentBoard()?.format ?? "")))
      return (target) => {
        const board = currentBoard();
        const lane = laneOf(target);
        const card = cardOf(target) ?? board?.elements.find((e) => e.lane === lane)?.id;
        if (card) chooseColumn(card);
      };
    return undefined;
  },
  hints: () => [
    ["Z", w.fold],
    ["A", w.choose],
  ],
});
