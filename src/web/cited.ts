/**
 * Where a card cited by `#ID` in a detail or a note leads, on the workspace shown:
 * the board that holds it, or the one that removed it, struck through (T343, T402);
 * a note cited by `#N`, the board it is on, or the removed board it was on (T432).
 */
import { holderOf, noteGoneFrom, noteHolderOf, retiredFrom } from "../domain/choose-board.ts";
import { asBoardId } from "../domain/ids.ts";
import { isNoteId } from "../domain/links.ts";
import { findBoard, type Workspace } from "../domain/workspace.ts";
import { t } from "./locale.ts";
import type { CitedCard, CitedId } from "./markdown.ts";
import { shown } from "./store.ts";

/**
 * Where a card cited by `#ID` leads (T343): the board that holds it, when one board alone does;
 * else the board that removed it, struck through, saying so (T402).
 */
export function cardBoard(id: CitedId): CitedCard | undefined {
  const ws = shown();
  if (isNoteId(id)) return noteBoard(ws, id);
  const held = holderOf(ws, id);
  const from = held === undefined ? retiredFrom(ws, id) : undefined;
  const board = asBoardId(held ?? from ?? "");
  if (!board) return undefined;
  return from ? { board, removed: t.citedRemoved(id, findBoard(ws, from)?.title ?? from) } : { board };
}

/** The board a note is on; or, struck through, the removed board it was on. */
function noteBoard(ws: Workspace, id: string): CitedCard | undefined {
  const held = asBoardId(noteHolderOf(ws, id) ?? "");
  if (held) return { board: held };
  const gone = noteGoneFrom(ws, id);
  const board = asBoardId(gone ?? "");
  if (!board) return undefined;
  return { board, removed: t.citedNoteGone(id, ws.removed.find((b) => b.id === gone)?.title ?? board) };
}
