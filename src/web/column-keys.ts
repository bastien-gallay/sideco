/**
 * G, then a digit, on a board of columns (T339): the keyboard goes to that column, on its first card, or on its
 * name when it has none. The digits alone are the tabs of the right panel (T338): G comes first, so they stay so.
 */
import { findFormat, hasColumns, lanesOf } from "../domain/formats.ts";
import { cardOf } from "./card-key.ts";
import { lead } from "./chords.ts";
import { focusCardInView } from "./lane-scroll.ts";
import { currentBoard } from "./store.ts";
import { digitOfKey } from "./tab-keys.ts";

/** Whether the keyboard is on the board: on a card or on the name of a lane. */
export const onBoard = (target: EventTarget | null): boolean =>
  cardOf(target) !== undefined || Boolean((target as Element | null)?.closest?.("text.lane-label"));

function toColumn(n: number): void {
  const board = currentBoard();
  const lane = board && hasColumns(findFormat(board.format)) ? lanesOf(board)[n - 1] : undefined;
  if (!board || lane === undefined) return;
  const first = board.elements.find((e) => e.lane === lane);
  if (first) focusCardInView(first.id);
  else document.querySelector<SVGElement>(`text.lane-label[data-lane="${CSS.escape(lane)}"]`)?.focus();
}

// A digit after G goes to its column, even one the board has not, never to a tab.
lead("g", {
  leads: onBoard,
  follow: (event) => {
    const n = digitOfKey(event);
    return n === undefined ? undefined : () => toColumn(n) ?? true;
  },
});
