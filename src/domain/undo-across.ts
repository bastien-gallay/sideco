/**
 * Undo and redo across two boards (T442). Cards moved to another board are two
 * gestures, one per board: their arrival there, their departure here. Taken back
 * one at a time, the cards would be on no board between the two. So an undo or a
 * redo on either board takes back the other half too, when the other board's last
 * gesture by the same author is that very half: the same cards, taken off one
 * board and laid on the other. Else it is refused as before.
 *
 * A command that wrote on several boards, each its own gesture, marks them as one (T692): a folder renamed. An
 * undo or a redo on any of those boards takes back them all, or none, naming the board in the way.
 */

import { CommandError } from "./command-fields.ts";
import type { BoardEvent } from "./events.ts";
import { noBoard } from "./guards.ts";
import { originHeld } from "./origin.ts";
import { type Reversal, reverse } from "./reverse.ts";
import { heldElsewhere } from "./transfer.ts";
import { type Gesture, removedBoard, type Who, whoseTrail } from "./undo.ts";
import { type Board, findBoard, findElement, type Workspace } from "./workspace.ts";

type Way = { kind: "undo" | "redo"; board: string; ifChanged?: "overwrite" | "keep" };

/** The cards a gesture's way back lays on its board, and those it takes off. */
function cardsOf(gesture: Gesture): { laid: string[]; taken: string[] } {
  const of = (event: "ElementRestored" | "ElementRemoved") =>
    gesture.inverse.flatMap((e: BoardEvent) => (e.event === event && "id" in e ? [e.id] : []));
  return { laid: of("ElementRestored"), taken: of("ElementRemoved") };
}

const same = (a: readonly string[], b: readonly string[]): boolean =>
  a.length > 0 && a.length === b.length && a.every((id) => b.includes(id));

/** The other half of a move to another board: its board, and whether this board's half is the one taking cards off. */
interface Partner {
  board: Board;
  takesHere: boolean;
}

/** The gestures of `who` on a board that this way takes back, the last on top. */
const trailOf = (b: Board, way: Way, who: Who): Gesture[] => b.trails[whoseTrail(who)]?.[way.kind] ?? [];

/**
 * Of a command that writes on several boards, each its own gesture, the mark of them all (T692): the seq of its
 * first event, as it will be recorded after `ws`. Only where it writes on more than one board.
 */
export function spanning<E extends BoardEvent>(ws: Workspace, events: E[]): E[] {
  if (new Set(events.map((e) => e.board)).size < 2) return events;
  return events.map((e) => ({ ...e, spans: ws.seq + 1 }));
}

/** What every board an undo writes on checks once its events are known: cards it holds elsewhere, its origin. */
function settle(ws: Workspace, board: Board, events: readonly BoardEvent[], leaving?: string): void {
  heldElsewhere(ws, board.id, events, leaving);
  originHeld(ws, board, events);
}

/** The other board whose last gesture by `who`, this way, is the other half of the one on `board`. */
function partner(ws: Workspace, board: Board, way: Way, who: Who): Partner | undefined {
  const top = (b: Board) => trailOf(b, way, who).at(-1);
  const mine = top(board);
  if (!mine || mine.blocked) return undefined;
  const here = cardsOf(mine);
  const takesHere = here.taken.length > 0;
  // A board the same undo took away (T366) is the other half of its redo.
  const back = ws.removed.filter((b) => way.kind === "redo" && top(b)?.inverse[0]?.event === "BoardRestored");
  const other = [...ws.boards, ...back].find((b) => {
    const theirs = b.id === board.id ? undefined : top(b);
    if (!theirs || theirs.blocked) return false;
    const there = cardsOf(theirs);
    // One half lays the cards the other takes off, and nothing else; the cards are still where they are taken off.
    const [lays, takes, from] = takesHere ? [there, here, board] : [here, there, b];
    return (
      lays.taken.length === 0 &&
      takes.laid.length === 0 &&
      same(lays.laid, takes.taken) &&
      takes.taken.every((id) => findElement(from, id))
    );
  });
  return other && { board: other, takesHere };
}

/** The other boards of a command that wrote on several, each taken back this way, or the board in the way. */
function spanned(ws: Workspace, board: Board, way: Way, who: Who, spans: number): Board[] {
  const of = (b: Board) => b.id !== board.id && trailOf(b, way, who).some((g) => g.spans === spans);
  // A board the gesture removed itself is its own (S533): its last gesture is this one, and it brings the board back.
  const own = (b: Board) => {
    const top = trailOf(b, way, who).at(-1);
    return top?.spans === spans && removedBoard(top);
  };
  // A board of it removed since, by another gesture: taken back without it, the folder would be cut.
  const gone = ws.removed.find((b) => of(b) && !own(b));
  if (gone)
    throw new CommandError(
      `cannot ${way.kind} it on "${board.id}" alone: "${gone.id}", of the same command, was removed since; bring it back first`,
    );
  const others = [...ws.boards, ...ws.removed].filter(of);
  // The other author's change is the undo's to refuse, or to overwrite; the same author's later gesture is in the way.
  const stuck = others.find((b) => trailOf(b, way, who).at(-1)?.spans !== spans);
  if (stuck)
    throw new CommandError(
      `cannot ${way.kind} it on "${board.id}" alone: "${stuck.id}", of the same command, changed since; ${way.kind} there first`,
    );
  return others;
}

/** An undo or a redo of a command that wrote on several boards: all of them, each its own gesture, marked as one again. */
function takeBackAll(ws: Workspace, board: Board, way: Way, who: Who, spans: number): Reversal {
  const all = [board, ...spanned(ws, board, way, who, spans)];
  // A board the other author changed since refuses it all, or keeps it all, as one board would (reverse.ts).
  const changed =
    way.ifChanged === "overwrite" ? undefined : all.find((b) => trailOf(b, way, who).at(-1)?.blocked);
  if (changed) return reverse(changed, true, way, who);
  const events = all.flatMap((b) => {
    const reversal = reverse(b, ws.boards.includes(b), way, who);
    settle(ws, b, reversal.events);
    return reversal.events;
  });
  return { events: spanning(ws, events) };
}

/** An undo or a redo on a board, the other half of a move to another board with it. */
export function takeBack(ws: Workspace, way: Way, who: Who): Reversal {
  const live = findBoard(ws, way.board);
  const board = live ?? ws.removed.find((b) => b.id === way.board);
  if (!board) throw noBoard(ws, way.board);
  const top = trailOf(board, way, who).at(-1);
  // A board removed with others by one gesture comes back with them (S533); removed since by another, it refuses.
  if (top?.spans !== undefined && (live || removedBoard(top)))
    return takeBackAll(ws, board, way, who, top.spans);
  const reversal = reverse(board, live !== undefined, way, who);
  const other = !reversal.refused ? partner(ws, board, way, who) : undefined;
  const theirs = other && reverse(other.board, ws.boards.includes(other.board), way, who);
  // Their half refused (never, as partner() leaves a blocked gesture out): this board's alone, as before.
  if (!other || !theirs || theirs.refused) {
    settle(ws, board, reversal.events);
    return reversal;
  }
  // The half that takes the cards off goes first: a card is never on two boards.
  const [first, then] = other.takesHere ? [reversal, theirs] : [theirs, reversal];
  const [onto, leaving] = other.takesHere ? [other.board, board] : [board, other.board];
  heldElsewhere(ws, onto.id, then.events, leaving.id);
  originHeld(ws, board, reversal.events);
  originHeld(ws, other.board, theirs.events);
  return { events: [...first.events, ...then.events] };
}
