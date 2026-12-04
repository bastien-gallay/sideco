/**
 * Whether the companion runs older code than its folder now holds (T394): the
 * newest file under the folder it runs from, the clone or the plugin's cache,
 * against the hour it started. Once stale, it stays so and is read no more.
 */
import { type Dirent, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Presence } from "../domain/presence.ts";

/** How often the code is looked at, whoever asks: one look serves every page and every health note. */
export const CODE_CHECK_MS = 25_000;

export interface CodeAge {
  /** When this run of the companion started. */
  readonly started: Date;
  /** Whether a file of its code changed since; looked at most every CODE_CHECK_MS. */
  stale(): boolean;
}

/** The last change of any file under `dir`, or of `dir` itself when it is a file (a binary's, T447), in milliseconds; 0 when it cannot be read. */
export function newestIn(dir: string): number {
  let entries: Dirent[];
  try {
    entries = readdirSync(dir, { recursive: true, withFileTypes: true });
  } catch {
    return statSync(dir, { throwIfNoEntry: false })?.mtimeMs ?? 0;
  }
  let newest = 0;
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    // A file gone between the listing and its stat counts for nothing.
    newest = Math.max(
      newest,
      statSync(join(entry.parentPath, entry.name), { throwIfNoEntry: false })?.mtimeMs ?? 0,
    );
  }
  return newest;
}

/** What the health notes and the presence say of a stale code: nothing while it is current. */
export function staleNote(code: CodeAge | undefined): Pick<Presence, "stale" | "started"> {
  return code?.stale() ? { stale: true, started: code.started.toISOString() } : {};
}

export function codeAge(
  dir: string,
  started = new Date(),
  every = CODE_CHECK_MS,
  now: () => number = Date.now,
): CodeAge {
  let stale = false;
  let lookedAt = Number.NEGATIVE_INFINITY;
  return {
    started,
    stale() {
      if (stale || now() - lookedAt < every) return stale;
      lookedAt = now();
      stale = newestIn(dir) > started.getTime();
      return stale;
    },
  };
}
