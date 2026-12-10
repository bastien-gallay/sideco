/**
 * The board's menu, ⋯ at the top (out of main.ts, tidy-first for T289): a new
 * board, the board's title and question (T289, T290), the exports, and
 * removing the board. It closes as a menu does: on a
 * click elsewhere, or on Escape, which gives its button the keyboard back.
 */
import { EXPORT_FORMATS, type ExportFormat } from "../domain/export/index.ts";
import { boardSheetWords, openBoardSheet } from "./board-sheet.ts";
import { askToRemove, openNewBoard } from "./boards.ts";
import { h, region } from "./dom.ts";
import { copiedMermaid, downloadBoard } from "./export-out.ts";
import { t } from "./locale.ts";
import { currentBoard } from "./store.ts";
import { FOLD_WORDS, toggleView } from "./view-fold.ts";

export interface BoardMenuModel {
  /** The board shown; whether it folds and its view, for the item that turns it (T589). */
  board: { id: string; title: string; view?: "folded"; folds: boolean } | undefined;
  live: boolean;
}

/** What the menu tells the page: words to say, and a board removed, which Undo may take back. */
export interface BoardMenuActs {
  say(text: string): void;
  removed(title: string): void;
}

export const boardMenu = h("details", { class: "menu board-menu" });

document.addEventListener("click", (event) => {
  if (boardMenu.open && !boardMenu.contains(event.target as Node)) boardMenu.open = false;
});
boardMenu.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !boardMenu.open) return;
  event.stopPropagation();
  boardMenu.open = false;
  boardMenu.querySelector("summary")?.focus();
});

/** Closes the menu, then does what was picked in it. */
function picked(act: () => unknown): () => void {
  return () => {
    boardMenu.open = false;
    act();
  };
}

/** What the menu was given to say a board removed: B then D says it as the menu's own item does (T353). */
let saidRemoved: (title: string) => void = () => {};

/** B then D: the board shown removed, as by the menu, once the page has asked. */
export function removeShownBoard(): void {
  const board = currentBoard();
  if (board) askToRemove(board.id, saidRemoved);
}

export function mountBoardMenu(acts: BoardMenuActs): (m: BoardMenuModel) => void {
  saidRemoved = acts.removed;
  return menuOf(acts);
}

/** Downloads the board shown; what an html page could not take in is said (T440). */
async function exportBoardAs(format: ExportFormat, acts: BoardMenuActs): Promise<void> {
  const board = currentBoard();
  const left = board && (await downloadBoard(board, format));
  if (left) acts.say(left);
}

/** A kanban whose stories split into tasks: its tasks folded under them, or its cards in their order (T589). */
function foldItem(m: BoardMenuModel): HTMLButtonElement | undefined {
  if (!m.board?.folds) return undefined;
  const words = m.board.view === "folded" ? FOLD_WORDS.plain : FOLD_WORDS.fold;
  return h(
    "button",
    { type: "button", class: "fold-view", disabled: !m.live, onclick: picked(toggleView) },
    words,
  );
}

function menuOf(acts: BoardMenuActs): (m: BoardMenuModel) => void {
  const exportAs = (format: ExportFormat) => exportBoardAs(format, acts);
  const copyMermaid = async (): Promise<void> => {
    const board = currentBoard();
    if (board) acts.say((await copiedMermaid(board)) ? t.mermaidCopied : t.clipboardRefused);
  };
  return region(boardMenu, (m: BoardMenuModel) => [
    h("summary", { title: t.boardMenu, "aria-label": t.boardMenu }, "⋯"),
    h(
      "div",
      { class: "menu-items" },
      h("button", { type: "button", onclick: picked(() => openNewBoard()) }, t.newBoardItem),
      m.board &&
        h(
          "button",
          {
            type: "button",
            disabled: !m.live,
            onclick: picked(() => m.board && openBoardSheet("title", m.board.id)),
          },
          boardSheetWords.item,
        ),
      foldItem(m),
      h("p", { class: "menu-heading" }, t.export),
      ...EXPORT_FORMATS.map((format) =>
        h(
          "button",
          { type: "button", disabled: !m.board, onclick: picked(() => exportAs(format)) },
          t.exportAs[format],
        ),
      ),
      h("button", { type: "button", disabled: !m.board, onclick: picked(copyMermaid) }, t.copyMermaid),
      h("p", { class: "menu-note" }, t.publishAll),
      m.board &&
        h(
          "button",
          {
            type: "button",
            class: "remove-board",
            title: t.removeBoard(m.board.title),
            disabled: !m.live,
            onclick: picked(() => m.board && askToRemove(m.board.id, acts.removed)),
          },
          t.removeBoardItem,
        ),
    ),
  ]);
}
