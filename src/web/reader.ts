/**
 * Who reads this page, as the companion says at api/reader: whether they hand
 * over to Claude (T470), and whose undo trail is theirs (T473). A guest through
 * the public host has their own, by e-mail; on this machine, and until the
 * companion says, it is the owner's, "human".
 */

/** Who reads, as the history names people: their trail, and the owner's name if a guest's (T474). */
export interface Reader {
  trail: string;
  owner?: string;
  /** The owner come through the door: what was done on this machine is theirs too. */
  owns?: boolean;
}

/** One reader for the page, told in place: a line asks for it as it is painted. */
const now: Reader = { trail: "human" };

/** The trail the page's Undo and Redo look at. */
export const readerTrail = (): string => now.trail;

/** The reader now, as the companion last said. */
export const readerNow = (): Readonly<Reader> => now;

/** The trail the companion named; anything else leaves the one read so far. */
export function readerIs(trail: unknown): void {
  if (typeof trail === "string" && trail !== "") now.trail = trail;
}

/** Asks the companion once who reads, keeps their trail, and says whether they hand over. */
export async function askReader(
  ask: (path: string) => Promise<Response> = fetch,
): Promise<{ handsOver: boolean }> {
  try {
    const answer = (await (await ask("api/reader")).json()) as {
      handsOver?: unknown;
      trail?: unknown;
      owner?: unknown;
    };
    readerIs(answer.trail);
    now.owns = answer.handsOver !== false;
    if (typeof answer.owner === "string" && answer.owner !== "") now.owner = answer.owner;
    return { handsOver: answer.handsOver !== false };
  } catch {
    // A page it cannot ask keeps the hand-over and the owner's trail: the server still decides.
    return { handsOver: true };
  }
}
