/**
 * Where a board or a card is in the page, as a whole address: the companion's
 * origin, then the link that sends the page already open there (`goLink`, T378). Given only for
 * what exists, so a link printed is never a dead one. The command line and the MCP tools say it
 * alike (T463).
 */
import { asBoardId, asElementId } from "./ids.ts";
import { isNoteId, type Links, linkOf } from "./links.ts";
import { type Board, findElement } from "./workspace.ts";

/**
 * The board's address, or one of its cards' or notes' when `card` names one; the page's own link from a companion
 * older than /go/ (T393). Undefined for a card the board does not hold.
 */
export function addressIn(
  origin: string,
  board: Board,
  card: string | undefined,
  links: Links,
): string | undefined {
  const id = asBoardId(board.id);
  if (!id) throw new Error(`board ${board.id} has no board id`);
  if (card === undefined) return `${origin}/${linkOf(links, id)}`;
  // A note's link opens its discussion (T406).
  if (isNoteId(card) && board.notes.some((n) => n.id === card)) return `${origin}/${linkOf(links, id, card)}`;
  const element = asElementId(card);
  if (!element || !findElement(board, element)) return undefined;
  return `${origin}/${linkOf(links, id, element)}`;
}
