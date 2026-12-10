/**
 * Cards passed to another board under their ids (T331), as when a kanban's done
 * cards go to its archive. No event of its own: the other board takes each card
 * back whole (`ElementRestored`, the one case where an id returns), then the board
 * it leaves removes it, so the journal, the page and undo read what they know.
 * Its links ride in `ElementRestored`; its threads follow it by `followCard` (T368).
 */

import { CommandError } from "./commands.ts";
import type { BoardEvent } from "./events.ts";
import { type ElementType, type Format, findType, lanesOf, noKind } from "./formats.ts";
import { noBoard, requireElement, requireFormat } from "./guards.ts";
import { idParts } from "./ids.ts";
import { minter } from "./minting.ts";
import { parentOf } from "./parent.ts";
import { placeNew } from "./placement.ts";
import { type Board, type Element, findBoard, findElement, type Workspace } from "./workspace.ts";

type Transfer = { board: string; ids: string[]; to: string; lane?: string };

/** A card on its way to another board: its kind there, and its place. */
export interface Crossing {
  el: Element;
  type: ElementType;
  col: number;
  lane: string;
}

/**
 * The kind a card becomes on another workshop: the one of its letter, its concept (T206), not of its name. An event
 * storming's system is external, as on a C4, whose own system is Y (S472, D51).
 */
function sameConcept(format: Format, letter: string): ElementType | undefined {
  return format.types.find((t) => t.prefix === letter);
}

/**
 * What to do with a card the other workshop refuses (D54): retype it here, first, to a kind both workshops share,
 * as a kanban's task to a story before a story map. Nothing when they share none.
 */
function retypeFirst(el: Element, here: Format, there: Format): string {
  // Named as this workshop names it, where the retype runs: an event storming's actor, a C4's person.
  const shared = here.types.find((h) => h.id !== el.type && there.types.some((t) => t.prefix === h.prefix));
  return shared ? `; sideco retype ${el.id} ${shared.id} first` : "";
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
  const fromFormat = requireFormat(from.format);
  const keepCol = format.layout === "timeline" && fromFormat.layout === "timeline";
  const cards = [...new Set(cmd.ids)].map((id) => {
    const el = requireElement(from, id);
    const letter = findType(fromFormat, el.type)?.prefix;
    if (!letter)
      throw new CommandError(`${el.id} is a "${el.type}", a kind ${fromFormat.name.en} does not know`);
    const type = sameConcept(format, letter);
    if (!type)
      throw new CommandError(
        `${noKind(format, `${el.type} (${letter})`)}: ${el.id} cannot go there${retypeFirst(el, fromFormat, format)}`,
      );
    const lane = cmd.lane ?? (lanesOf(to).includes(el.lane) ? el.lane : undefined);
    const place = placeNew(to, format, type, {
      col: keepCol ? el.col : undefined,
      lane: format.layout === "columns" ? lane : undefined,
    });
    return { el, type, ...place };
  });
  return { to, cards };
}

/**
 * A card moved keeps its id: under a letter its kind took before, it moves only where no kind holds that letter, as
 * `claim` allows (S472). Elsewhere the id would say another concept, an actor X7 an external on a C4.
 */
function idHolds(el: Element, type: ElementType, format: Format, board: string): void {
  const { prefix } = idParts(el.id);
  if (prefix === type.prefix || !format.types.some((t) => t.prefix === prefix)) return;
  const other = sameConcept(format, prefix)?.id;
  throw new CommandError(
    `${el.id} cannot move to "${board}": ${prefix} stands for ${other} there, not ${type.id}; sideco renumber ${el.id} first`,
  );
}

export function transfer(ws: Workspace, from: Board, cmd: Transfer): BoardEvent[] {
  const { to, cards: taken } = crossing(ws, from, cmd);
  const format = requireFormat(to.format);
  for (const { el, type } of taken) {
    // A board never holds the card it details (S13, T575): a copy, a new card, may go.
    if (to.origin === el.id)
      throw new CommandError(`${el.id} cannot move to "${to.id}": that board details it`);
    idHolds(el, type, format, to.id);
  }
  const moving = new Set(taken.map(({ el }) => el.id));
  const { fell, left } = parentsOnMove(from, to, moving);
  const restored = taken.map(
    ({ el, type, col, lane }): BoardEvent => ({
      event: "ElementRestored",
      board: to.id,
      id: el.id,
      type: type.id,
      label: el.label,
      col,
      lane,
      detail: el.detail,
      done: el.done,
      ...(el.labels?.length ? { labels: [...el.labels] } : {}),
      ...(el.formerIds?.length ? { formerIds: [...el.formerIds] } : {}),
      ...(parentOf(from, el) && !fell.includes(el) ? { parent: el.parent } : {}),
      by: el.by,
      ...(el.author ? { addedBy: el.author } : {}),
      addedSeq: el.addedSeq,
      // A link comes with the card when its other end comes too: the later of the two brings it.
      edges: from.edges
        .filter((edge) => edge.src === el.id || edge.dst === el.id)
        .map(({ src, dst, label, by }) => ({ src, dst, label, by })),
    }),
  );
  const removed = taken.map(({ el }): BoardEvent => ({ event: "ElementRemoved", board: from.id, id: el.id }));
  const detached = left.map(
    (part): BoardEvent => ({
      event: "ElementDetached",
      board: from.id,
      id: part.id,
      parent: part.parent ?? "",
    }),
  );
  return [...restored, ...detached, ...removed];
}

/**
 * The parents a move to another board undoes (T455), which the command says: the cards moved whose parent neither
 * goes with them nor is on the board they go to, and the parts the cards moved leave behind.
 */
export function parentsOnMove(
  from: Board,
  to: Board | undefined,
  moving: ReadonlySet<string>,
): { fell: Element[]; left: Element[] } {
  const fell = from.elements.filter((el) => {
    const parent = moving.has(el.id) ? parentOf(from, el) : undefined;
    return parent !== undefined && !moving.has(parent.id) && !(to && findElement(to, parent.id));
  });
  const left = from.elements.filter((part) => {
    const parent = moving.has(part.id) ? undefined : parentOf(from, part);
    return parent !== undefined && moving.has(parent.id);
  });
  return { fell, left };
}

/**
 * An undo or a redo that would bring a card back on `board` while another board
 * holds it, or on the board that details it: refused, so that an id is never on two boards. The other board's undo goes first,
 * or in the same step (`leaving`, the board the same undo takes the card off, T442).
 */
export function heldElsewhere(
  ws: Workspace,
  board: string,
  events: readonly BoardEvent[],
  leaving?: string,
): void {
  for (const e of events) {
    if (e.event !== "ElementRestored" && e.event !== "ElementAdded") continue;
    const other = ws.boards.find((b) => b.id !== board && b.id !== leaving && findElement(b, e.id));
    if (other) throw new CommandError(`${e.id} is on "${other.id}" now: undo there first`);
    // Nor on the board that details it now (T575).
    if (findBoard(ws, board)?.origin === e.id)
      throw new CommandError(`"${board}" details ${e.id} now: it cannot come back on it`);
  }
}

/**
 * Cards copied to another board (T398): each a new card under the next id of its letter, with its
 * detail, its labels and the links between the cards copied; a link to a card left behind stays here.
 * The cards copied stay, and so do their notes: a new id and a new `addedSeq` keep `followCard` out of it.
 */
export function copy(ws: Workspace, from: Board, cmd: Transfer): { events: BoardEvent[]; minted: string } {
  const { to, cards } = crossing(ws, from, cmd);
  const next = minter(ws);
  const copied = cards.map((card) => ({ ...card, id: next(card.type.prefix) }));
  const idOf = new Map(copied.map(({ el, id }) => [el.id, id]));
  const added = copied.flatMap(({ el, id, type, col, lane }): BoardEvent[] => [
    { event: "ElementAdded", board: to.id, id, type: type.id, label: el.label, col, lane, detail: el.detail },
    ...(el.labels ?? []).map((label): BoardEvent => ({ event: "ElementLabeled", board: to.id, id, label })),
  ]);
  // A link between the copies stays a link, as any link written now (T455).
  const links = from.edges.flatMap((edge): BoardEvent[] => {
    const [s, d] = [idOf.get(edge.src), idOf.get(edge.dst)];
    if (!s || !d) return [];
    const kind = edge.undirected ? { undirected: true as const } : {};
    return [{ event: "EdgeAdded", board: to.id, src: s, dst: d, label: edge.label, ...kind }];
  });
  // A part copied with its parent is a part of the parent's copy.
  const parts = copied.flatMap(({ el, id }): BoardEvent[] => {
    const parent = parentOf(from, el)?.id;
    const copied = parent === undefined ? undefined : idOf.get(parent);
    return copied ? [{ event: "ElementAttached", board: to.id, id, parent: copied }] : [];
  });
  return { events: [...added, ...links, ...parts], minted: [...idOf.values()].join(" ") };
}
