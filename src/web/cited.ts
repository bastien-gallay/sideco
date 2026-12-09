/**
 * Where a card cited by `#ID` in a detail or a note leads, on the workspace shown:
 * the board that holds it, or the one that removed it, struck through (T343, T402);
 * a note cited by `#N`, the board it is on, or the removed board it was on (T432).
 */
import { citedBoard } from "../domain/choose-board.ts";
import { asBoardId } from "../domain/ids.ts";
import { isNoteId } from "../domain/links.ts";
import type { CitedId } from "../domain/markdown.ts";
import { findBoard } from "../domain/workspace.ts";
import { t } from "./locale.ts";
import type { CitedCard } from "./markdown.ts";
import { shown } from "./store.ts";

/**
 * Where a card cited by `#ID` leads (T343): the board that holds it, when one board alone does;
 * else the board that removed it, struck through, saying so (T402); a note's alike (T432).
 */
export function cardBoard(id: CitedId): CitedCard | undefined {
  const ws = shown();
  const cited = citedBoard(ws, id);
  const board = asBoardId(cited?.board ?? "");
  if (!cited || !board) return undefined;
  if (!cited.gone) return { board };
  const removed = isNoteId(id)
    ? t.citedNoteGone(id, ws.removed.find((b) => b.id === cited.board)?.title ?? board)
    : t.citedRemoved(id, findBoard(ws, cited.board)?.title ?? board);
  return { board, removed };
}
