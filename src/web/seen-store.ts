/**
 * Where the journal stood the last time each board was on screen in this
 * browser (out of main.ts): what Claude did since is measured from there.
 */

const SEEN = "sideco.seen";

export function readSeen(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(SEEN) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

export function writeSeen(board: string, seq: number): void {
  try {
    const seen = readSeen();
    if (seen[board] === seq) return;
    seen[board] = seq;
    localStorage.setItem(SEEN, JSON.stringify(seen));
  } catch {
    // Without storage, every visit is a first one: nothing is marked.
  }
}
