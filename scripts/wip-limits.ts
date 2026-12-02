/**
 * The limits of the backlog's To do and Next columns, as docs/kanban.md defines
 * them: N = floor(T / 2) + 1 cards in To do, N × M in Next.
 *
 *   T: the median number of tasks that entered To do per active day, over the
 *      last ten active days.
 *   M: the number of active days in the last ten calendar days.
 *   An active day is a day with a commit on origin/main, in local time.
 *
 *   bun scripts/wip-limits.ts [JOURNAL]   (default .sideco/boards.jsonl)
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

interface Event {
  ts: string;
  event: string;
  board?: string;
  id?: string;
  type?: string;
  lane?: string;
  to?: string;
}

export interface Limits {
  activeDays: string[];
  entered: number[];
  t: number;
  n: number;
  m: number;
  next: number;
  lanes: Record<string, number>;
}

const BOARD = "backlog";
const WINDOW = 10;

/** A day as YYYY-MM-DD, in local time. */
export const localDay = (iso: string): string => new Date(iso).toLocaleDateString("en-CA");

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? (s[mid] ?? 0) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
};

/** The ten calendar days that end on `today`, oldest first. */
const calendar = (today: string): string[] =>
  Array.from({ length: WINDOW }, (_, k) => {
    const d = new Date(`${today}T12:00:00`);
    d.setDate(d.getDate() - (WINDOW - 1 - k));
    return d.toLocaleDateString("en-CA");
  });

export function limits(events: Event[], commitDays: string[], today: string): Limits {
  const lane = new Map<string, string>();
  const type = new Map<string, string>();
  const entered = new Map<string, number>();
  const removedFrom = new Map<string, string>();
  for (const e of events) {
    if (e.board !== BOARD || !e.id) continue;
    if (e.event === "ElementRenumbered" && e.to) {
      for (const m of [lane, type]) {
        const v = m.get(e.id);
        m.delete(e.id);
        if (v !== undefined) m.set(e.to, v);
      }
      if (e.type) type.set(e.to, e.type);
    } else if (e.event === "ElementRemoved") {
      const l = lane.get(e.id);
      if (l !== undefined) removedFrom.set(e.id, l);
      lane.delete(e.id);
    }
    else if (e.lane && ["ElementAdded", "ElementRestored", "ElementMoved"].includes(e.event)) {
      if (e.type) type.set(e.id, e.type);
      // A card brought back (an undo) returns to its lane: it enters nothing.
      const was =
        e.event === "ElementMoved"
          ? lane.get(e.id)
          : e.event === "ElementRestored"
            ? removedFrom.get(e.id)
            : undefined;
      if (e.lane === "todo" && was !== "todo" && type.get(e.id) === "task") {
        const day = localDay(e.ts);
        entered.set(day, (entered.get(day) ?? 0) + 1);
      }
      lane.set(e.id, e.lane);
    }
  }
  const days = [...new Set(commitDays)].sort();
  const activeDays = days.slice(-WINDOW);
  const perDay = activeDays.map((d) => entered.get(d) ?? 0);
  const t = median(perDay);
  const n = Math.floor(t / 2) + 1;
  const m = calendar(today).filter((d) => days.includes(d)).length;
  const lanes: Record<string, number> = {};
  for (const l of lane.values()) lanes[l] = (lanes[l] ?? 0) + 1;
  return { activeDays, entered: perDay, t, n, m, next: n * m, lanes };
}

if (import.meta.main) {
  const journal = process.argv[2] ?? ".sideco/boards.jsonl";
  const events = readFileSync(journal, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Event);
  const commitDays = execFileSync("git", ["log", "origin/main", "--format=%ad", "--date=format-local:%Y-%m-%d"], {
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean);
  const r = limits(events, commitDays, localDay(new Date().toISOString()));
  console.log(`active days  ${r.activeDays.join(" ")}`);
  console.log(`entered      ${r.entered.join(" ")}  → T = ${r.t}`);
  console.log(`To do        ≤ N = ${r.n}   (now ${r.lanes.todo ?? 0})`);
  console.log(`Next         ≤ N × M = ${r.n} × ${r.m} = ${r.next}   (now ${r.lanes["lane-1"] ?? 0})`);
}
