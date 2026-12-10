/**
 * The card a board details (S13): the board says where it comes from, one card, and the card opens that one
 * board, found by looking for it. One fact written, read both ways; one for one, so no board is ever told twice.
 * An id is given once in the project: the card is found by its id alone, whichever board holds it now.
 */
import { CommandError } from "./commands.ts";
import type { BoardEvent } from "./events.ts";
import { type Board, findElement, type Workspace } from "./workspace.ts";

/** Where a board comes from: the card, and the board that holds it now with its title, when one does. */
export interface Origin {
  card: string;
  board?: string;
  label?: string;
}

export function originOf(ws: Workspace, board: Pick<Board, "origin">): Origin | undefined {
  const card = board.origin;
  if (!card) return undefined;
  const holder = ws.boards.find((b) => findElement(b, card));
  const el = holder && findElement(holder, card);
  return holder && el ? { card, board: holder.id, label: el.label } : { card };
}

/** The board a card opens, if one does: the live board whose origin it is. */
export const detailedIn = (ws: Workspace, card: string): Board | undefined =>
  ws.boards.find((b) => b.origin === card);

/** A card may be a board's origin: on a board, not that one, and opening no other. Answers the board it is on. */
export function checkOrigin(ws: Workspace, board: string, card: string): Board {
  const holder = ws.boards.find((b) => findElement(b, card));
  if (!holder) throw new CommandError(`no card ${card} on any board`);
  if (holder.id === board)
    throw new CommandError(`a board does not detail its own card: ${card} is on "${board}"`);
  const other = detailedIn(ws, card);
  if (other && other.id !== board)
    throw new CommandError(`${card} opens "${other.id}" already: one card, one board (clear it there first)`);
  return holder;
}

/**
 * A card given a new id: the board it opens follows it, live or removed, as its links and notes do; and so does
 * every way back that would give a board that card again, so that an undo never names a card gone.
 */
export function followNewId(ws: Workspace, from: string, to: string): void {
  for (const b of [...ws.boards, ...ws.removed]) {
    if (b.origin === from) b.origin = to;
    for (const trail of Object.values(b.trails))
      for (const gesture of [...trail.undo, ...trail.redo])
        gesture.inverse = gesture.inverse.map((back) =>
          back.event === "BoardOriginSet" && back.origin === from ? { ...back, origin: to } : back,
        );
  }
}

/** The board a card opens, by its id and title: what the page draws and says of it. */
export function opensOf(ws: Workspace, card: string): { id: string; title: string } | undefined {
  const board = detailedIn(ws, card);
  return board && { id: board.id, title: board.title };
}

/**
 * An undo or a redo that would give a board back its card while another board took it meanwhile: refused,
 * so that a card never opens two boards. Nor may it leave a board holding the card it details (T575), read once
 * all its events are played: an origin cleared and a card brought back in one step is not that. `board`: the one
 * the undo is on, a removed one carrying its origin still.
 */
export function originHeld(ws: Workspace, board: Board, events: readonly BoardEvent[]): void {
  for (const e of events) {
    const card = originGiven(board, e);
    const other = card ? detailedIn(ws, card) : undefined;
    if (card && other && other.id !== board.id)
      throw new CommandError(`${card} opens "${other.id}" already: one card, one board`);
  }
  const origin = ownCardAfter(board, events);
  if (origin) throw new CommandError(`"${board.id}" details ${origin} now: it cannot hold it`);
}

/** The card an event makes the board detail: "" when it lets it go, undefined when it says nothing of it. */
const originGiven = (board: Board, e: BoardEvent): string | undefined =>
  e.event === "BoardOriginSet" ? e.origin : e.event === "BoardRestored" ? (board.origin ?? "") : undefined;

/** The card the board details and holds once the events are played, if it does. */
function ownCardAfter(board: Board, events: readonly BoardEvent[]): string | undefined {
  let origin = board.origin;
  const held = new Map<string, boolean>();
  for (const e of events) {
    origin = originGiven(board, e) ?? origin;
    if (e.event === "ElementRestored" || e.event === "ElementAdded") held.set(e.id, true);
    if (e.event === "ElementRemoved") held.set(e.id, false);
  }
  return origin && (held.get(origin) ?? findElement(board, origin) !== undefined) ? origin : undefined;
}
