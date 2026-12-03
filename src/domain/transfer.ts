/**
 * Cards passed to another board under their ids (T331), as when a kanban's done
 * cards go to its archive. No event of its own: the other board takes each card
 * back whole (`ElementRestored`, the one case where an id returns), then the board
 * it leaves removes it, so the journal, the page and undo read what they know.
 * Its links ride in `ElementRestored`; its threads follow it by `followCard` (T368).
 */
import { CommandError } from "./commands.ts";
import type { BoardEvent } from "./events.ts";
import { findType, lanesOf } from "./formats.ts";
import { noBoard, requireElement, requireFormat } from "./guards.ts";
import { placeNew } from "./placement.ts";
import { type Board, type Element, findBoard, findElement, type Workspace } from "./workspace.ts";

type Transfer = { board: string; ids: string[]; to: string; lane?: string };

/** A card on its way to another board: its kind there, and its place. */
export interface Crossing {
  el: Element;
  type: string;
  col: number;
  lane: string;
}

/**
 * Where the cards go on the other board, moved (T331) or copied (T398): the lane they had when that
 * board has it, else `--lane` or the kind's home; from one timeline to another, their column (T367).
 */
export function crossing(ws: Workspace, from: Board, cmd: Transfer): { to: Board; cards: Crossing[] } {
  if (cmd.to === from.id) throw new CommandError(`the cards are already on "${from.id}"`);
  const to = findBoard(ws, cmd.to);
  if (!to) throw noBoard(ws, cmd.to);
  const format = requireFormat(to.format);
  // From one timeline to another, each card keeps its column (T367): the next column would gather them all.
  const keepCol = format.layout === "timeline" && requireFormat(from.format).layout === "timeline";
  const cards = [...new Set(cmd.ids)].map((id) => {
    const el = requireElement(from, id);
    const type = findType(format, el.type);
    if (!type) throw new CommandError(`${format.name.en} has no "${el.type}": ${el.id} cannot go there`);
    const lane = cmd.lane ?? (lanesOf(to).includes(el.lane) ? el.lane : undefined);
    const place = placeNew(to, format, type, {
      col: keepCol ? el.col : undefined,
      lane: format.layout === "columns" ? lane : undefined,
    });
    return { el, type: type.id, ...place };
  });
  return { to, cards };
}

export function transfer(ws: Workspace, from: Board, cmd: Transfer): BoardEvent[] {
  const { to, cards: taken } = crossing(ws, from, cmd);
  const restored = taken.map(
    ({ el, type, col, lane }): BoardEvent => ({
      event: "ElementRestored",
      board: to.id,
      id: el.id,
      type,
      label: el.label,
      col,
      lane,
      detail: el.detail,
      done: el.done,
      ...(el.labels?.length ? { labels: [...el.labels] } : {}),
      ...(el.formerIds?.length ? { formerIds: [...el.formerIds] } : {}),
      by: el.by,
      addedSeq: el.addedSeq,
      // A link comes with the card when its other end comes too: the later of the two brings it.
      edges: from.edges
        .filter((edge) => edge.src === el.id || edge.dst === el.id)
        .map(({ src, dst, label, by }) => ({ src, dst, label, by })),
    }),
  );
  const removed = taken.map(({ el }): BoardEvent => ({ event: "ElementRemoved", board: from.id, id: el.id }));
  return [...restored, ...removed];
}

/**
 * An undo or a redo that would bring a card back on `board` while another board
 * holds it: refused, so that an id is never on two boards. The other board's undo goes first.
 */
export function heldElsewhere(ws: Workspace, board: string, events: readonly BoardEvent[]): void {
  for (const e of events) {
    if (e.event !== "ElementRestored" && e.event !== "ElementAdded") continue;
    const other = ws.boards.find((b) => b.id !== board && findElement(b, e.id));
    if (other) throw new CommandError(`${e.id} is on "${other.id}" now: undo there first`);
  }
}
