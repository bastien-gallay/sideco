/**
 * A retro's piles in the interchange file (T668): the card on top of a pile says the pile, its cards top first,
 * so that a pile topped more than once comes back in its order. A pile the file says oddly (a card it does not
 * hold, of a kind that does not gather, already in another pile, or alone) is left out, as an unknown field is:
 * the board still comes in.
 */
import type { Command } from "../commands.ts";
import { type Format, findType } from "../formats.ts";
import { membersOf } from "../groups.ts";
import type { Board, Element } from "../workspace.ts";

/** The pile a card writes: on its top only, the pile top first, when it holds more than one card. */
export function pileOf(board: Board, e: Element): { pile?: string[] } {
  const members = membersOf(board, e.group);
  return members.length > 1 && members[0]?.id === e.id ? { pile: members.map((m) => m.id) } : {};
}

/** A pile as the file says it: the ids it lists, nothing else. */
export const readPile = (pile: unknown): string[] | undefined =>
  Array.isArray(pile) ? pile.filter((id): id is string => typeof id === "string") : undefined;

/** The cards of the file a pile can hold: by their id, of one kind that gathers. */
interface Held {
  id?: string;
  type: string;
  pile?: string[];
}

/** The commands that make the file's piles again: each gathered, then topped from its bottom up to its top. */
export function pilesOf(
  board: string,
  format: Format | undefined,
  elements: readonly Held[],
  named: (id: string) => string,
): Command[] {
  const kinds = new Map(elements.flatMap((e) => (e.id ? [[e.id, e.type] as const] : [])));
  const taken = new Set<string>();
  return elements.flatMap((e): Command[] => {
    const kind = e.id ? kinds.get(e.id) : undefined;
    if (!e.pile || !kind || !format || findType(format, kind)?.gathers !== true) return [];
    const ids = [...new Set(e.pile)].filter((id) => kinds.get(id) === kind && !taken.has(id));
    if (ids[0] !== e.id || ids.length < 2) return [];
    for (const id of ids) taken.add(id);
    const said = ids.map(named);
    return [
      { kind: "gather", board, ids: said },
      ...said.toReversed().map((id) => ({ kind: "top", board, id }) as const),
    ];
  });
}
