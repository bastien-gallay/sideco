/**
 * The leading letters of the board (T339, T353), on a card or a lane's name:
 * - G, then a digit, on a board of columns: the keyboard goes to that column, on its first card, or on its name
 *   when it has none;
 * - C, then Z: the column folds, or opens; then A: every card of it is chosen. On a story map, the column is
 *   the activity: C then Z folds the activity of the card, with its steps, or opens it (T416); C then A
 *   chooses its stories (T400);
 * - H, on a story map, the lane across: H then Z folds the lane of the story, or opens it; H then A chooses
 *   its stories (T400).
 */

import { foldsActivities } from "../domain/activities.ts";
import { findFormat, hasColumns, lanesOf } from "../domain/formats.ts";
import type { Locale } from "../domain/i18n.ts";
import { laneStack } from "../domain/layout/folded.ts";
import { storiesOfActivity, storiesOfLane } from "../domain/story-gestures.ts";
import { storyLanes } from "../domain/story-lanes.ts";
import { findElement } from "../domain/workspace.ts";
import { cardOf } from "./card-key.ts";
import { lead } from "./chords.ts";
import { chooseAll, chooseColumn } from "./chosen-more.ts";
import { foldOf, storyLaneOf } from "./fold-rules.ts";
import { foldLane, toggleFocus } from "./lane-fold.ts";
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
  // A story lane's chevron is H's, not the column's (T400).
  if (head?.closest(".heads-rows")) return undefined;
  return head?.dataset.lane ?? head?.dataset.fold;
}

function toColumn(n: number): void {
  const board = currentBoard();
  const lane = board && hasColumns(findFormat(board.format)) ? lanesOf(board)[n - 1] : undefined;
  if (!board || lane === undefined) return;
  const first = laneStack(board, lane)[0]?.e;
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
    // On a story map, the activity's stories (T400).
    if (key === "a" && onActivities())
      return (target) => {
        const board = onActivities();
        const el = board && findElement(board, cardOf(target) ?? "");
        if (board && el) chooseAll(el.id, storiesOfActivity(board, el));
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

/** The board shown, when it is a story map whose activities fold and choose their stories. */
function onActivities() {
  const board = currentBoard();
  return board && foldsActivities(board) ? board : undefined;
}

/** The board shown, when it is a story map whose lanes are drawn. */
function storyMapBoard() {
  const board = currentBoard();
  return board && storyLanes(board).length > 0 ? board : undefined;
}

/** The lane the keyboard is in: the story's, or the lane whose name or fold it is on. */
function storyLaneAt(target: EventTarget | null): string | undefined {
  const board = currentBoard();
  const card = cardOf(target);
  if (card) return board ? storyLaneOf(board, card) : undefined;
  // A story lane's name and chevron are lifted into the margin's rows; an activity's chevron is not.
  const head = (target as Element | null)?.closest?.<SVGElement>(
    "text.slice-label, .heads-rows .lane-fold, .lane-focus",
  );
  return head?.dataset.lane ?? head?.dataset.fold ?? head?.dataset.versionFocus;
}

const H_WORDS: Record<Locale, { fold: string; choose: string; focus: string }> = {
  en: {
    fold: "fold the lane, or open it",
    choose: "choose the lane's stories",
    focus: "the lane alone, or all again",
  },
  fr: {
    fold: "replier le couloir, ou l'ouvrir",
    choose: "choisir les stories du couloir",
    focus: "le couloir seul, ou tout de nouveau",
  },
};

// The lane across a story map, beside C, the column (T400).
lead("h", {
  leads: (target) => storyMapBoard() !== undefined && storyLaneAt(target) !== undefined,
  follow: (event) => {
    const key = event.key.toLowerCase();
    if (key === "z")
      return (target) => {
        const board = storyMapBoard();
        const lane = storyLaneAt(target);
        if (board && lane !== undefined) foldLane(board, lane);
      };
    // From a story, or from its lane's name: the keyboard stays on the story, or goes to the lane's first.
    if (key === "a")
      return (target) => {
        const board = storyMapBoard();
        const lane = storyLaneAt(target);
        const stories = board && lane !== undefined ? storiesOfLane(board, lane) : [];
        const on = cardOf(target) ?? stories[0];
        if (on) chooseAll(on, stories);
      };
    // The lane in focus, the rest folded; again, all as it was (S503).
    if (key === "f")
      return (target) => {
        const board = storyMapBoard();
        const lane = storyLaneAt(target);
        if (board && lane !== undefined) toggleFocus(board, lane);
      };
    return undefined;
  },
  hints: () => [
    ["Z", H_WORDS[locale].fold],
    ["A", H_WORDS[locale].choose],
    ["F", H_WORDS[locale].focus],
  ],
});
