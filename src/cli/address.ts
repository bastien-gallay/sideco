/**
 * Where a board or a card is in the page, as a whole address: the companion's
 * origin, then the link that sends the page already open there (`goLink`, T378). Given only for
 * what exists, so a link printed is never a dead one.
 */
import { asBoardId, asElementId } from "../domain/ids.ts";
import { isNoteId, type Links, linkOf } from "../domain/links.ts";
import { type Board, findElement } from "../domain/workspace.ts";
import { UsageError } from "./argv.ts";
import type { Server } from "./client.ts";

/** The board's address, or one of its cards' when `card` names one; the page's own link from a companion older than /go/ (T393). */
export function addressOf(origin: string, board: Board, card: string | undefined, links: Links): string {
  const id = asBoardId(board.id);
  if (!id) throw new Error(`board ${board.id} has no board id`);
  if (card === undefined) return `${origin}/${linkOf(links, id)}`;
  // A note's link opens its discussion (T406).
  if (isNoteId(card) && board.notes.some((n) => n.id === card)) return `${origin}/${linkOf(links, id, card)}`;
  const element = asElementId(card);
  if (!element || !findElement(board, element)) throw new UsageError(`no ${card} on ${board.id}`);
  return `${origin}/${linkOf(links, id, element)}`;
}

/** Says, apart from the address, that the companion runs code older than /go/ links, and how to renew it (T393). */
export function warnIfOld(server: Server | undefined): void {
  if (server?.links === "hash")
    console.error(
      "the companion runs older code: `sideco stop`, then `sideco url`, gives links that bring the open page",
    );
}
