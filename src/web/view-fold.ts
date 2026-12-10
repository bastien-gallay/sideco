/**
 * A kanban's view: folded, each story with its tasks under it, or plain, the cards in their order (T457). The
 * palette's switch says it and turns it; out of palette.ts and main.ts so that other gestures can turn it too.
 */
import { findFormat } from "../domain/formats.ts";
import { foldsTasks } from "../domain/viewing.ts";
import type { Board } from "../domain/workspace.ts";
import { locale } from "./locale.ts";
import { currentBoard, isLive, send } from "./store.ts";

/** The view's words: messages.ts is at its ceiling. */
export const FOLD_WORDS = {
  en: { name: "Folded", tip: "Folded: each story with its tasks under it; off, the cards in their order" },
  fr: {
    name: "Replié",
    tip: "Replié : chaque story avec ses tâches dessous ; sinon, les cartes dans leur ordre",
  },
}[locale];

/** Whether the board can fold: a kanban whose stories split into tasks. */
export const foldable = (board: Board | undefined): board is Board =>
  board !== undefined && foldsTasks(findFormat(board.format));

/** The board shown folded, or plain; false where it cannot fold, or the past is shown. */
export function viewFolded(on: boolean): boolean {
  const board = currentBoard();
  if (!foldable(board) || !isLive()) return false;
  void send({ kind: "view", board: board.id, ...(on ? { view: "folded" as const } : {}) });
  return true;
}
