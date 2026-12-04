/**
 * Which done cards an archive takes (T442, S161): every card done on the board,
 * but one a link ties to a card still open there, whatever the link, and a task
 * attached to its open story (T455). A card cited as #ID in a detail ties nothing.
 * The CLI says which stay and why; the page's gesture asks the same (T443).
 */
import { isDone } from "./formats.ts";
import { parentOf } from "./parent.ts";
import { type Board, findElement } from "./workspace.ts";

/** A done card that stays, and the open cards it is linked to. */
export interface Staying {
  id: string;
  open: string[];
}

export interface Archiving {
  /** The done cards that go, in the order of the board. */
  take: string[];
  stay: Staying[];
}

export function archiving(board: Board): Archiving {
  const open = (id: string): boolean => {
    const el = findElement(board, id);
    return el !== undefined && !isDone(board, el);
  };
  const take: string[] = [];
  const stay: Staying[] = [];
  for (const el of board.elements) {
    if (!isDone(board, el)) continue;
    const linked = board.edges.flatMap(({ src, dst }) =>
      src === el.id && open(dst) ? [dst] : dst === el.id && open(src) ? [src] : [],
    );
    const parent = parentOf(board, el);
    const parts = board.elements.filter((part) => parentOf(board, part) === el && !isDone(board, part));
    const ties = [
      ...(parent && open(parent.id) ? [parent.id] : []),
      ...linked,
      ...parts.map((part) => part.id),
    ];
    if (ties.length === 0) take.push(el.id);
    else stay.push({ id: el.id, open: [...new Set(ties)] });
  }
  return { take, stay };
}
