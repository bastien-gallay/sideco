/**
 * The demo's reset (T498): its journal is made again from the seed, a batch as
 * `sideco apply` reads it. The seed is replayed into a journal of its own
 * first: a bad line refuses the reset and leaves the old journal whole. Only
 * then does the new journal take the old one's place, so the ids come out
 * the same at each reset.
 */
import { existsSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Command } from "../domain/commands.ts";
import type { Actor } from "../domain/events.ts";
import { Hub } from "./hub.ts";
import { JOURNAL_FILES, openJournal } from "./journal.ts";

/** Makes the journal of `dir` again from `seed`, written by `actor`; throws, the journal untouched, on a bad line. */
export function seedJournal(dir: string, seed: readonly Command[], actor: Actor): void {
  const fresh = join(dir, "seeding");
  rmSync(fresh, { recursive: true, force: true });
  try {
    if (seed.length > 0) new Hub(openJournal(fresh)).dispatch(seed, { actor });
    for (const name of JOURNAL_FILES) {
      const made = join(fresh, name);
      if (existsSync(made)) renameSync(made, join(dir, name));
      else rmSync(join(dir, name), { force: true });
    }
  } finally {
    rmSync(fresh, { recursive: true, force: true });
  }
}
