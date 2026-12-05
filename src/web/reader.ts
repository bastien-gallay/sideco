/**
 * Who reads this page, as the companion says at api/reader: whether they hand
 * over to Claude (T470), and whose undo trail is theirs (T473). A guest through
 * the public host has their own, by e-mail; on this machine, and until the
 * companion says, it is the owner's, "human".
 */

let mine = "human";

/** The trail the page's Undo and Redo look at. */
export const readerTrail = (): string => mine;

/** The trail the companion named; anything else leaves the one read so far. */
export function readerIs(trail: unknown): void {
  if (typeof trail === "string" && trail !== "") mine = trail;
}

/** Asks the companion once who reads, keeps their trail, and says whether they hand over. */
export async function askReader(
  ask: (path: string) => Promise<Response> = fetch,
): Promise<{ handsOver: boolean }> {
  try {
    const answer = (await (await ask("api/reader")).json()) as { handsOver?: unknown; trail?: unknown };
    readerIs(answer.trail);
    return { handsOver: answer.handsOver !== false };
  } catch {
    // A page it cannot ask keeps the hand-over and the owner's trail: the server still decides.
    return { handsOver: true };
  }
}
