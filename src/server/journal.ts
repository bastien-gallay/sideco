/**
 * The journal on disk: one JSON object per line, appended and never rewritten.
 * It is the only durable state; everything else is rebuilt from it at start-up.
 */
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { isDesignEvent, isKnownEvent, type Recorded } from "../domain/events.ts";
import type { Journal } from "./hub.ts";
import { Refused } from "./refused.ts";

/** The files of a journal, in its folder. */
export const JOURNAL_FILES = ["boards.jsonl", "sessions.jsonl"] as const;

/**
 * Two files, one order. Board events, and what is true of the whole project (the
 * colour of a label's key), go to `boards.jsonl`, which is meant to be
 * committed: it is the design history. Session events (prompts, commands run) go
 * to `sessions.jsonl`, which stays on this machine. `seq` orders them together.
 */
/** Past this weight, a start drops from the session trace what no page shows (T570): a few days of work. */
export const SESSIONS_CAP = 8 * 1024 * 1024;

export function openJournal(dir: string, { sessionsCap = SESSIONS_CAP } = {}): Journal {
  const boards = join(dir, JOURNAL_FILES[0]);
  const sessions = join(dir, JOURNAL_FILES[1]);
  return {
    dir,
    // Only the companion that holds the project writes the trace (its server.json says so): nothing lands between read and rename.
    trim(keep) {
      if (!existsSync(sessions) || statSync(sessions).size <= sessionsCap) return false;
      const kept = readFileSync(sessions, "utf8")
        .split("\n")
        .filter((line) => {
          if (line.trim() === "") return false;
          const event = upcast(JSON.parse(line));
          return event === undefined || keep(event);
        });
      const fresh = `${sessions}.trimmed`;
      writeFileSync(fresh, kept.length > 0 ? `${kept.join("\n")}\n` : "");
      renameSync(fresh, sessions);
      return true;
    },
    load() {
      return [...read(boards), ...read(sessions)].sort((a, b) => a.seq - b.seq);
    },
    append(events) {
      if (events.length === 0) return;
      mkdirSync(dir, { recursive: true });
      write(boards, events.filter(isDesignEvent));
      write(
        sessions,
        events.filter((e) => !isDesignEvent(e)),
      );
    },
  };
}

/** What the journal of `dir` weighs on disk, in bytes: the more it weighs, the longer a start takes. */
export function journalBytes(dir: string): number {
  return [join(dir, "boards.jsonl"), join(dir, "sessions.jsonl")]
    .filter((path) => existsSync(path))
    .reduce((sum, path) => sum + statSync(path).size, 0);
}

/** A journal that cannot be read as it is: the user's to mend, with the line named. */
export class JournalError extends Refused {
  override name = "JournalError";
}

/** A line git writes where two sides of a merge could not be joined (T358). */
const CONFLICT = /^(<{7}|={7}|>{7})( |$)/;
const CONFLICTED = "holds a git conflict marker; keep one side of the conflict, then start again";
const DAMAGED = "is not valid JSON; the journal is damaged at that line";

function read(path: string): Recorded[] {
  if (!existsSync(path)) return [];
  const events: Recorded[] = [];
  readFileSync(path, "utf8")
    .split("\n")
    .forEach((line, index) => {
      if (line.trim() === "") return;
      let raw: unknown;
      try {
        raw = JSON.parse(line);
      } catch {
        throw new JournalError(`${path}:${index + 1} ${CONFLICT.test(line) ? CONFLICTED : DAMAGED}`);
      }
      const event = upcast(raw);
      if (event) events.push(event);
    });
  return events;
}

function write(path: string, events: readonly Recorded[]): void {
  if (events.length > 0) appendFileSync(path, `${events.map((e) => JSON.stringify(e)).join("\n")}\n`);
}

/** A journal kept in memory, for tests and previews. */
export function memoryJournal(initial: readonly Recorded[] = []): Journal {
  const lines = [...initial];
  return {
    load: () => [...lines],
    append: (events) => {
      lines.push(...events);
    },
  };
}

/**
 * The single place where an old line becomes a current event. An event written
 * by a newer build under a name this one does not know is left out of the
 * projection, and stays in the file.
 */
function upcast(raw: unknown): Recorded | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const line = raw as Record<string, unknown>;
  if (!isKnownEvent(line.event) || typeof line.seq !== "number") return undefined;
  return line as unknown as Recorded;
}
