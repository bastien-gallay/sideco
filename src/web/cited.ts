/**
 * Where a card cited by `#ID` in a detail or a note leads, on the workspace shown:
 * the board that holds it, or the one that removed it, struck through (T343, T402).
 */
import { holderOf, retiredFrom } from "../domain/choose-board.ts";
import { asBoardId, type ElementId } from "../domain/ids.ts";
import { findBoard } from "../domain/workspace.ts";
import { t } from "./locale.ts";
import type { CitedCard } from "./markdown.ts";
import { shown } from "./store.ts";

/**
 * Where a card cited by `#ID` leads (T343): the board that holds it, when one board alone does;
 * else the board that removed it, struck through, saying so (T402).
 */
export function cardBoard(id: ElementId): CitedCard | undefined {
  const ws = shown();
  const held = holderOf(ws, id);
  const from = held === undefined ? retiredFrom(ws, id) : undefined;
  const board = asBoardId(held ?? from ?? "");
  if (!board) return undefined;
  return from ? { board, removed: t.citedRemoved(id, findBoard(ws, from)?.title ?? from) } : { board };
}
