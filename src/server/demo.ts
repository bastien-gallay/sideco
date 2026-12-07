/**
 * The public demo (T497): a space anyone writes in, with no identity. What it
 * may hold is bounded here, so that a stranger cannot fill the machine: the
 * edge (Cloudflare) limits the rate, the space its size. A batch past a limit
 * is refused whole, and the refusal names the limit. Only what the batch
 * changed is weighed: a full board still lets cards go, and a stranger who
 * fills one does not close the others.
 */
import type { Workspace } from "../domain/model.ts";

/**
 * What the demo holds at most: boards, removed ones (undo keeps them), what each holds, a batch; and the events
 * its journal keeps since the last reset, which it holds in memory (T533). A text is bounded for all (LIMITS).
 */
export const DEMO_LIMITS = {
  boards: 12,
  removed: 50,
  cards: 150,
  links: 300,
  notes: 150,
  batch: 20,
  events: 20_000,
  /** What one batch adds: a command may make many events, as a card's labels (T541). */
  added: 200,
  /** What a request weighs: a whole batch, at its longest, is a quarter of it (T541). */
  bytes: 1024 * 1024,
  /** How far behind a page catches up event by event; further, it starts again from a snapshot (T542). */
  behind: 500,
  /** The pages one address follows the demo in, and all addresses together (T542). */
  streamsFrom: 8,
  streams: 200,
  /** What a page's stream holds unread before it is let go: the page comes back from where it was (T542). */
  queued: 8 * 1024 * 1024,
} as const;

/** Why a batch that turned `before` into `after` goes past the demo's limits, if it does. */
export function overDemo(before: Workspace, after: Workspace): string | undefined {
  const { boards, removed, cards, links, notes, events, added } = DEMO_LIMITS;
  // Since its last reset, the journal starts again from nothing: its seq counts what came since (T533).
  if (after.seq > events) return "The demo is full until its next reset";
  if (after.seq - before.seq > added) return `a batch adds ${added} changes at most in the demo`;
  if (after.boards.length > Math.max(boards, before.boards.length))
    return `the demo holds ${boards} boards at most`;
  if (after.removed.length > Math.max(removed, before.removed.length))
    return `the demo keeps ${removed} removed boards at most: undo one, or wait for the next reset`;
  for (const board of after.boards.filter((one) => one.changedSeq > before.seq)) {
    if (board.elements.length > cards) return `a board holds ${cards} cards at most in the demo`;
    if (board.edges.length > links) return `a board holds ${links} links at most in the demo`;
    if (board.notes.length > notes) return `a board holds ${notes} notes at most in the demo`;
  }
  return undefined;
}

/** Why a batch of `count` commands is too long for the demo, if it is. */
export const demoBatch = (count: number): string | undefined =>
  count > DEMO_LIMITS.batch ? `a batch holds ${DEMO_LIMITS.batch} commands at most in the demo` : undefined;

/**
 * Why a visitor's request is refused before its body is read, if it is (T541): what writes says its length, as a
 * browser does, and stays within what a batch weighs. A read carries no body.
 */
export function demoBody(request: Request): { error: string; status: number } | undefined {
  if (request.method === "GET" || request.method === "HEAD") return undefined;
  const length = request.headers.get("content-length");
  if (length === null) return { error: "say the length of what you send", status: 411 };
  if (!(Number(length) <= DEMO_LIMITS.bytes))
    return { error: `a request weighs ${DEMO_LIMITS.bytes} bytes at most in the demo`, status: 413 };
  return undefined;
}
