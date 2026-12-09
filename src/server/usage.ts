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
import { homeDir } from "./home.ts";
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

const FORMAT_IDS = new Set(FORMATS.map((f) => f.id));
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
  private readonly counts = new Map<string, number>();
  private flushedAt: number;

  constructor(
    readonly home = homeDir(),
    private readonly now: () => Date = () => new Date(),
  ) {
    this.flushedAt = now().getTime();
  }

  get dir(): string {
    return join(this.home, "usage");
  }

  /** Whether `sideco usage on` was typed: a file, looked at every few seconds at most. */
  on(): boolean {
    const at = this.now().getTime();
    if (at - this.seen.at >= SWITCH_MS) this.seen = { on: existsSync(join(this.dir, "on")), at };
    return this.seen.on;
  }

  /** One gesture as one line; nothing when off or when its name is none of ours. */
  note(gesture: Gesture): void {
    if (!this.on() || !USAGE_NAMES.has(gesture.name)) return;
    const via = VIAS.find((v) => v === gesture.via);
    const format =
      typeof gesture.format === "string" && FORMAT_IDS.has(gesture.format) ? gesture.format : undefined;
    const line: GestureLine = {
      ts: this.now().toISOString(),
      surface: gesture.surface,
      name: gesture.name,
      ...(via && { via }),
      ...(format && { format }),
      outcome: gesture.outcome,
    };
    this.write([line]);
  }

  /** `n` more of `name` today; written within the hour. */
  count(surface: Surface, name: string, n = 1): void {
    if (!this.on() || !USAGE_NAMES.has(name) || !Number.isInteger(n) || n < 1) return;
    const key = `${this.now().toISOString().slice(0, 10)}|${surface}|${name}`;
    this.counts.set(key, (this.counts.get(key) ?? 0) + n);
    if (this.now().getTime() - this.flushedAt >= FLUSH_MS) this.flush();
  }

  /** Writes the counts held so far, one line per day, surface and name. */
  flush(): void {
    this.flushedAt = this.now().getTime();
    if (this.counts.size === 0) return;
    const lines = [...this.counts].map(([key, n]): CountLine => {
      const [day = "", surface, name = ""] = key.split("|");
      return { day, surface: surface as Surface, name, n };
    });
    this.counts.clear();
    this.write(lines);
  }

  private write(lines: readonly (GestureLine | CountLine)[]): void {
    mkdirSync(this.dir, { recursive: true });
    const file = join(this.dir, `${this.now().toISOString().slice(0, 7)}.jsonl`);
    appendFileSync(file, lines.map((line) => `${JSON.stringify(line)}\n`).join(""));
  }
}
