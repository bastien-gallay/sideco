/**
 * The usage journal (T576, S491): which gestures and commands are used, never
 * what they say. Off unless `sideco usage on` was typed; nothing leaves the
 * machine. A gesture is one line of `usage/<year>-<month>.jsonl` under the home
 * of Sideco; a hook, sent thousands of times a day, is a count by day (D55).
 */
import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { FORMATS } from "../domain/formats.ts";
import { COMMAND_KINDS, PAGE_GESTURES, VIAS, type Via } from "../domain/usage-names.ts";
import { homeDir, usageDir, usageSwitch } from "./home.ts";
import { TOOLS } from "./mcp-tools.ts";

export type Surface = "page" | "cli" | "mcp" | "hook";
export type Outcome = "ok" | "refused";

/** A gesture as a line, and the only keys a line has: no title, no text can enter (D55 a). */
export interface GestureLine {
  ts: string;
  surface: Surface;
  name: string;
  via?: Via;
  format?: string;
  outcome: Outcome;
}

/** A name counted over a day, and the only keys a count has. */
export interface CountLine {
  day: string;
  surface: Surface;
  name: string;
  n: number;
}

/** Every name a line may carry: the commands, the page's own gestures, each action of each MCP tool. */
export const USAGE_NAMES: ReadonlySet<string> = new Set([
  ...COMMAND_KINDS,
  ...PAGE_GESTURES,
  ...TOOLS.flatMap((tool) => Object.keys(tool.actions).map((action) => `${tool.name}.${action}`)),
]);

const FORMAT_IDS: ReadonlySet<string> = new Set(FORMATS.map((f) => f.id));
const VIA_SET: ReadonlySet<string> = new Set(VIAS);
/** How long the switch is trusted before it is looked at again. */
const SWITCH_MS = 5000;
/** How often the counts are written, at the latest; also when the companion stops. */
const FLUSH_MS = 60 * 60 * 1000;

export interface Gesture {
  surface: Surface;
  name: string;
  via?: unknown;
  format?: unknown;
  outcome: Outcome;
}

export class Usage {
  private seen = { on: false, at: Number.NEGATIVE_INFINITY };
  private readonly counts = new Map<string, CountLine>();
  private flushedAt: number;

  constructor(
    readonly home = homeDir(),
    private readonly now: () => Date = () => new Date(),
  ) {
    this.flushedAt = now().getTime();
  }

  /** Whether `sideco usage on` was typed: a file, looked at every few seconds at most. */
  on(): boolean {
    const at = this.now().getTime();
    if (at - this.seen.at >= SWITCH_MS) this.seen = { on: existsSync(usageSwitch(this.home)), at };
    return this.seen.on;
  }

  /** Gestures as lines, in one write; nothing when off, and nothing of one whose name is none of ours. */
  note(gestures: readonly Gesture[]): void {
    if (!this.on()) return;
    const ts = this.now().toISOString();
    const lines = gestures.filter((g) => USAGE_NAMES.has(g.name)).map((g) => lineOf(g, ts));
    if (lines.length > 0) this.write(lines);
  }

  /** `n` more of `name` today; written within the hour. */
  count(surface: Surface, name: string, n = 1): void {
    if (!this.on() || !USAGE_NAMES.has(name) || !Number.isInteger(n) || n < 1) return;
    const now = this.now();
    const day = now.toISOString().slice(0, 10);
    const key = `${day}|${surface}|${name}`;
    const held = this.counts.get(key) ?? { day, surface, name, n: 0 };
    held.n += n;
    this.counts.set(key, held);
    if (now.getTime() - this.flushedAt >= FLUSH_MS) this.flush();
  }

  /** Writes the counts held so far, one line per day, surface and name; turned off meanwhile, drops them. */
  flush(): void {
    this.flushedAt = this.now().getTime();
    const lines = [...this.counts.values()];
    this.counts.clear();
    if (lines.length > 0 && this.on()) this.write(lines);
  }

  /** Each line in the file of its own month: a day's counts written after midnight stay with their day. */
  private write(lines: readonly (GestureLine | CountLine)[]): void {
    const dir = usageDir(this.home);
    mkdirSync(dir, { recursive: true });
    const months = Map.groupBy(lines, (line) => ("day" in line ? line.day : line.ts).slice(0, 7));
    for (const [month, held] of months)
      appendFileSync(join(dir, `${month}.jsonl`), held.map((line) => `${JSON.stringify(line)}\n`).join(""));
  }
}

/** The line of a gesture, built key by key: whatever else the gesture carries stays out (D55 a). */
function lineOf(gesture: Gesture, ts: string): GestureLine {
  const via = typeof gesture.via === "string" && VIA_SET.has(gesture.via) ? (gesture.via as Via) : undefined;
  const format =
    typeof gesture.format === "string" && FORMAT_IDS.has(gesture.format) ? gesture.format : undefined;
  return {
    ts,
    surface: gesture.surface,
    name: gesture.name,
    ...(via && { via }),
    ...(format && { format }),
    outcome: gesture.outcome,
  };
}
