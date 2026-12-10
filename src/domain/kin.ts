/**
 * The kin of a card: where a kind is split into another (`leadsTo.splits`, as a
 * kanban's story into its tasks), the part names the card it is attached to, its
 * parent (T455): the story then has tasks, and so many of them done; the task has its
 * story. Where a kind gathers (`gathers`, as a retro's point), the cards that say the
 * same are one group, with no direction (T456): its oldest counts the others, which
 * name it. Any link is a link, and says nothing here.
 */
import { isDone } from "./formats.ts";
import { gatherable, membersOf, withTheirGroups } from "./groups.ts";
import { DEFAULT_LOCALE, type Locale, WORDS } from "./i18n.ts";
import { holds, parentOf, splits } from "./parent.ts";
import { type Board, type Element, findElement } from "./workspace.ts";

export interface Kin {
  /** The card it splits, by its id: the first linked, when it splits several. */
  parent: string | undefined;
  /** How many other cards it splits. */
  others: number;
  /** The cards that split it, in the order they were linked, and how many are done. */
  children: string[];
  done: number;
  /** The cards linked say the same as this one, where they would be its parts: they are counted, not done. */
  gathered: boolean;
}

/** Whether `dst` would join `src`: gathered with it, or a part of it, as a task of its story. */
const joins = (board: Board, src: Element | undefined, dst: Element | undefined): boolean =>
  gatherable(board, src, dst) || holds(board, src, dst);

/** Whether the cards of this kind are gathered, where another kind is split. */
const gathers = (board: Board, el: Element | undefined): boolean => gatherable(board, el, el);

/** Whether a card is in a pile, as the page shows one (T456): gathered, with a top over it or cards under it. */
export const inPile = (kin: Kin): boolean =>
  kin.gathered && (kin.parent !== undefined || kin.children.length > 0);

export function kinOf(board: Board, id: string): Kin {
  const el = findElement(board, id);
  if (gathers(board, el)) return gatheredOf(board, id, el);
  // A part names its parent; a parent gone, or no longer of the kind it is a part of, is not said (T455).
  const children = board.elements.filter((child) => child.parent === id && splits(board, el, child));
  const parent = el && parentOf(board, el);
  return {
    parent: parent && splits(board, parent, el) ? parent.id : undefined,
    others: 0,
    children: children.map((child) => child.id),
    done: children.filter((child) => isDone(board, child)).length,
    gathered: false,
  };
}

/** The kin of a card of a kind that gathers: read from its group (T456), whose oldest counts the others. */
function gatheredOf(board: Board, id: string, el: Element | undefined): Kin {
  const members = membersOf(board, el?.group);
  const head = members.length > 1 ? members[0] : undefined;
  const others = head?.id === id ? members.slice(1) : [];
  return {
    parent: head && head.id !== id ? head.id : undefined,
    others: 0,
    children: others.map((other) => other.id),
    done: 0,
    gathered: true,
  };
}

/** What the card wears beside its id: its story for a task, its tasks done among all for a story. */
export function kinMark(kin: Kin): string | undefined {
  if (kin.parent) return `↳ ${kin.parent}${kin.others > 0 ? ` +${kin.others}` : ""}`;
  if (kin.children.length === 0) return undefined;
  return kin.gathered ? `+${kin.children.length}` : `${kin.done}/${kin.children.length}`;
}

/** The same in words, for the tooltip and the Detail tab; undefined for a card without kin. */
export function kinSaid(board: Board, id: string, locale: Locale = DEFAULT_LOCALE): string | undefined {
  const kin = kinOf(board, id);
  const w = WORDS[locale];
  const parent = kin.parent ? findElement(board, kin.parent) : undefined;
  const named = parent ? `${parent.id} ${parent.label.replace(/\s+/g, " ").trim()}` : "";
  if (parent) return kin.gathered ? w.sameAs(named, kin.others) : w.splits(named, kin.others);
  if (kin.children.length === 0) return undefined;
  return kin.gathered ? w.sameCount(kin.children.length) : w.splitDone(kin.done, kin.children.length);
}

/** The card a gathered card is seen as: the oldest of its group, or itself out of any. */
function rootOf(board: Board, id: string): string {
  const members = membersOf(board, findElement(board, id)?.group);
  return members.length > 1 && members[0] ? members[0].id : id;
}

/**
 * Among cards chosen together, the one the others can be joined to: the first that takes them all. Where cards are
 * gathered, it is the oldest of them and of their groups: the card the group is seen as once gathered (T456).
 */
export function headOf(board: Board, ids: readonly string[]): string | undefined {
  const of = (id: string): Element | undefined => findElement(board, id);
  if (ids.length < 2) return undefined;
  const head = ids.find((first) =>
    ids.every((other) => other === first || joins(board, of(first), of(other))),
  );
  if (head === undefined || !gathers(board, of(head))) return head;
  const chosen = ids.map(of).filter((el): el is Element => el !== undefined);
  return withTheirGroups(board, chosen)[0]?.id;
}

/** The cards chosen that are not joined to their head yet, nor it to them: those a link from it would join. */
export function toJoin(board: Board, ids: readonly string[]): string[] {
  const head = headOf(board, ids);
  if (head === undefined) return [];
  const attached = (id: string): boolean => findElement(board, id)?.parent === head;
  return ids.filter((id) => id !== head && rootOf(board, id) !== head && !attached(id));
}
