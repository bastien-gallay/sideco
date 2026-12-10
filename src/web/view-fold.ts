/**
 * A kanban's view: folded, each story with its tasks under it, or plain, the cards in their order (T457). The
 * palette's switch says it and turns it, and so do the board's menu and B then F (T589).
 */
import { findFormat } from "../domain/formats.ts";
import { foldsTasks } from "../domain/viewing.ts";
import type { Board } from "../domain/workspace.ts";
import { locale } from "./locale.ts";
import { currentBoard, isLive, send } from "./store.ts";

/** The view's words: messages.ts is at its ceiling. */
export const FOLD_WORDS = {
  en: {
    name: "Folded",
    tip: "Folded: each story with its tasks under it; off, the cards in their order",
    fold: "Fold each story's tasks under it",
    plain: "Lay the cards out in their order",
    key: "fold the tasks, or lay them out",
  },
  fr: {
    name: "Replié",
    tip: "Replié : chaque story avec ses tâches dessous ; sinon, les cartes dans leur ordre",
    fold: "Replier les tâches sous leur story",
    plain: "Remettre les cartes dans leur ordre",
    key: "replier les tâches, ou les déplier",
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

/** The other view of the board shown: folded if plain, plain if folded; false where it cannot fold. */
export function toggleView(): boolean {
  const board = currentBoard();
  return foldable(board) && viewFolded(board.view !== "folded");
}
