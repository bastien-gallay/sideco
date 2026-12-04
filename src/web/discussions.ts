/**
 * The discussions of a board as the page shows them: what each is about, who is
 * waited for, its notes; the open ones in the order they were opened, the closed
 * ones the latest first.
 */
import type { Actor } from "../domain/events.ts";
import { glyph, type Pair, pairKey, samePair } from "../domain/model.ts";
import { threads } from "../domain/threads.ts";
import { type Board, findElement, type Thread } from "../domain/workspace.ts";

/** An open discussion, as the page shows it. */
export interface Discussion {
  /** The id of the note that opened it. */
  id: string;
  /**
   * The card it is about; without a label, the card is gone. A link's: its pair `T1>T2`, said by the titles of
   * its cards (T333). Undefined: the whole board.
   */
  on: { id: string; label: string | undefined } | undefined;
  /** Who is waited for: whoever did not speak last. */
  waits: "you" | "claude";
  notes: { id: string; by: Actor; text: string; at: string }[];
}

/** The board's open discussions, in the order they were opened. */
export function discussions(board: Board): Discussion[] {
  return threads(board)
    .filter((thread) => !thread.resolved && shown(board, thread))
    .map(asDiscussion(board));
}

/** The board's resolved discussions, the latest opened first: closed, never out of reach. */
export function resolvedDiscussions(board: Board): Discussion[] {
  return threads(board)
    .filter((thread) => thread.resolved && shown(board, thread))
    .reverse()
    .map(asDiscussion(board));
}

/** A link's discussions leave the page with the link, and come back with it (T333). */
const shown = (board: Board, thread: Thread): boolean => {
  const link = thread.notes[0]?.link;
  return !link || edgeOf(board, link) !== undefined;
};

const edgeOf = (board: Board, link: Pair) => board.edges.find((e) => samePair(e, link));

/** What a discussion is about: its card, or its link by its pair, said by the titles of its two cards (T333). */
function aboutOf(board: Board, thread: Thread): Discussion["on"] {
  const link = thread.notes[0]?.link;
  const title = (id: string) => findElement(board, id)?.label ?? id;
  if (link) {
    const edge = edgeOf(board, link);
    return { id: pairKey(link), label: `${title(link.src)} ${glyph(edge ?? {})} ${title(link.dst)}` };
  }
  // A card's title stays unsaid once the card is gone: the page says so.
  return thread.target ? { id: thread.target, label: findElement(board, thread.target)?.label } : undefined;
}

const asDiscussion =
  (board: Board) =>
  (thread: Thread): Discussion => ({
    id: thread.id,
    on: aboutOf(board, thread),
    waits: thread.notes.at(-1)?.by === "human" ? "claude" : "you",
    notes: thread.notes.map(({ id, by, text, at }) => ({ id, by, text, at })),
  });
