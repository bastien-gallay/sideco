/**
 * The kin of a card: where a kind is split into another (`leadsTo.splits`, as a
 * kanban's story into its tasks), the part names the card it is attached to, its
 * parent (T455): the story then has tasks, and so many of them done; the task has its
 * story. Where a kind gathers (`gathers`, as a retro's observation), a link from one
 * card of it to another says they are one idea: the first counts the others, which
 * name it. Any other link is a link, and says nothing here.
 */
import { findFormat, findType, isDone } from "./formats.ts";
import { DEFAULT_LOCALE, type Locale, WORDS } from "./i18n.ts";
import { holds } from "./parent.ts";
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

/** Whether a link from `src` to `dst` gathers them: two cards of a kind that gathers. */
function gathersWith(board: Board, src: Element | undefined, dst: Element | undefined): boolean {
  const format = findFormat(board.format);
  if (!format || !src || !dst) return false;
  return findType(format, src.type)?.gathers === true && src.type === dst.type;
}

/** Whether `dst` would join `src`: gathered with it, or a part of it, as a task of its story. */
const joins = (board: Board, src: Element | undefined, dst: Element | undefined): boolean =>
  gathersWith(board, src, dst) || holds(board, src, dst);

/** Whether the cards of this kind are gathered by a link, where another kind is split. */
function gathers(board: Board, el: Element | undefined): boolean {
  const format = findFormat(board.format);
  return format !== undefined && el !== undefined && findType(format, el.type)?.gathers === true;
}

/** A link without a direction is a relation between the two cards, never a split nor a gathering (T332). */
const directed = (e: { undirected?: true }): boolean => !e.undirected;

export function kinOf(board: Board, id: string): Kin {
  const el = findElement(board, id);
  if (gathers(board, el)) return gatheredOf(board, id, el);
  // A part names its parent; a parent gone, or no longer of the kind it is a part of, is not said (T455).
  const parent = el?.parent === undefined ? undefined : findElement(board, el.parent);
  const children = board.elements.filter((child) => child.parent === id && holds(board, el, child));
  return {
    parent: parent && holds(board, parent, el) ? parent.id : undefined,
    others: 0,
    children: children.map((child) => child.id),
    done: children.filter((child) => isDone(board, child)).length,
    gathered: false,
  };
}

/** The kin of a card of a kind that gathers: read from its links, as one idea. */
function gatheredOf(board: Board, id: string, el: Element | undefined): Kin {
  const ends = (edges: typeof board.edges, pick: (e: (typeof board.edges)[number]) => string): Element[] =>
    edges.map((e) => findElement(board, pick(e))).filter((other): other is Element => other !== undefined);
  const from = ends(
    board.edges.filter((e) => e.dst === id && directed(e)),
    (e) => e.src,
  ).filter((other) => gathersWith(board, other, el));
  const to = ends(
    board.edges.filter((e) => e.src === id && directed(e)),
    (e) => e.dst,
  ).filter((other) => gathersWith(board, el, other));
  return {
    parent: from[0]?.id,
    others: Math.max(0, from.length - 1),
    children: to.map((child) => child.id),
    done: to.filter((child) => isDone(board, child)).length,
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

/** The card a gathered card says the same as, at the end of the line: itself when it names none. */
function rootOf(board: Board, id: string): string {
  const seen = new Set<string>();
  let at = id;
  for (let kin = kinOf(board, at); kin.gathered && kin.parent && !seen.has(at); kin = kinOf(board, at)) {
    seen.add(at);
    at = kin.parent;
  }
  return at;
}

/**
 * Among cards chosen together, the one the others can be joined to: the first that takes them all. Where cards are
 * gathered, it is the card that one already says the same as: a group keeps one head, which counts them all.
 */
export function headOf(board: Board, ids: readonly string[]): string | undefined {
  const of = (id: string): Element | undefined => findElement(board, id);
  if (ids.length < 2) return undefined;
  const head = ids.find((first) =>
    ids.every((other) => other === first || joins(board, of(first), of(other))),
  );
  return head === undefined ? undefined : rootOf(board, head);
}

/** The cards chosen that are not joined to their head yet, nor it to them: those a link from it would join. */
export function toJoin(board: Board, ids: readonly string[]): string[] {
  const head = headOf(board, ids);
  if (head === undefined) return [];
  const linked = (a: string, b: string): boolean => board.edges.some((e) => e.src === a && e.dst === b);
  const attached = (id: string): boolean => findElement(board, id)?.parent === head;
  return ids.filter(
    (id) =>
      id !== head && rootOf(board, id) !== head && !attached(id) && !linked(head, id) && !linked(id, head),
  );
}
