/**
 * A card cited by `#` while it is typed (T344): the `#` before the caret, and
 * the cards that answer what follows it. No page here, so the tests read it.
 */

import { fold } from "../domain/find.ts";
import { threads } from "../domain/threads.ts";
import type { Workspace } from "../domain/workspace.ts";

/** A card that may be cited: its id and its title. */
export interface Citable {
  id: string;
  label: string;
}

/** The `#` just before the caret, from the start of a word, and what follows it; undefined out of one. */
export function citing(text: string, caret: number): { from: number; query: string } | undefined {
  const typed = /(?:^|[^\p{L}\p{N}_])#([\p{L}\p{N}]*)$/u.exec(text.slice(0, caret));
  const query = typed?.[1];
  return query === undefined ? undefined : { from: caret - query.length - 1, query };
}

/** The cards whose id starts with the query, then those whose title holds it, `limit` at most. */
export function answering(cards: readonly Citable[], query: string, limit = 8): Citable[] {
  const wanted = fold(query);
  const byId = cards.filter((c) => fold(c.id).startsWith(wanted));
  const first = new Set(byId);
  const byTitle = cards.filter((c) => !first.has(c) && fold(c.label).includes(wanted));
  return [...byId, ...byTitle].slice(0, limit);
}

/**
 * What `#` offers: the project's cards, those of the board shown first, then its
 * discussions still open, each by its opening note's first line (T432).
 */
export function citableOf(ws: Workspace, here: string | undefined): Citable[] {
  const boards = [...ws.boards].sort((a, b) => Number(b.id === here) - Number(a.id === here));
  const cards = boards.flatMap((b) => b.elements.map((e) => ({ id: e.id, label: e.label })));
  const notes = boards.flatMap((b) =>
    threads(b)
      .filter((t) => !t.resolved)
      .map((t) => ({ id: t.id, label: t.notes[0]?.text.split("\n")[0] ?? "" })),
  );
  return [...cards, ...notes];
}
