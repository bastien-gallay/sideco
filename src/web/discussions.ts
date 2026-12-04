/**
 * The discussions of a board as the page shows them: what each is about, who is
 * waited for, its notes; the open ones in the order they were opened, the closed
 * ones the latest first.
 */
import type { Actor } from "../domain/events.ts";
import { threads } from "../domain/threads.ts";
import { type Board, findElement } from "../domain/workspace.ts";

/** An open discussion, as the page shows it. */
export interface Discussion {
  /** The id of the note that opened it. */
  id: string;
  /** The card it is about; without a label, the card is gone. Undefined: the whole board. */
  on: { id: string; label: string | undefined } | undefined;
  /** Who is waited for: whoever did not speak last. */
  waits: "you" | "claude";
  notes: { id: string; by: Actor; text: string; at: string }[];
}

/** The board's open discussions, in the order they were opened. */
export function discussions(board: Board): Discussion[] {
  return threads(board)
    .filter((thread) => !thread.resolved)
    .map(asDiscussion(board));
}

/** The board's resolved discussions, the latest opened first: closed, never out of reach. */
export function resolvedDiscussions(board: Board): Discussion[] {
  return threads(board)
    .filter((thread) => thread.resolved)
    .reverse()
    .map(asDiscussion(board));
}

const asDiscussion =
  (board: Board) =>
  (thread: ReturnType<typeof threads>[number]): Discussion => ({
    id: thread.id,
    on: thread.target ? { id: thread.target, label: findElement(board, thread.target)?.label } : undefined,
    waits: thread.notes.at(-1)?.by === "human" ? "claude" : "you",
    notes: thread.notes.map(({ id, by, text, at }) => ({ id, by, text, at })),
  });
