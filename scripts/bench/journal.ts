/**
 * A synthetic journal for the bench (T590): a project's history made up from a
 * seed, never read from a real ~/.sideco. Agent sessions take turns, each a
 * prompt, some tool calls and a few gestures on the boards, and the human acts
 * between them; nine events in ten are the session trace, as in a real project
 * (R7). The same seed writes the same files.
 *
 *   SIDECO_HOME=$(mktemp -d) bun scripts/bench/journal.ts [--events 100000] [--seed 1]
 *
 * Past 8 MB of trace, the first companion to open it trims what no page shows
 * (T570): copy the folder before a run that must start from the same files.
 */
import { mkdirSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { CommandError, type Command } from "../../src/domain/commands.ts";
import type { Context } from "../../src/domain/decide.ts";
import type { Recorded } from "../../src/domain/events.ts";
import type { Board } from "../../src/domain/model.ts";
import { real, register } from "../../src/server/home.ts";
import { Hub } from "../../src/server/hub.ts";
import { JOURNAL_FILES, memoryJournal, openJournal } from "../../src/server/journal.ts";

export interface BenchOptions {
  events: number;
  seed: number;
}

/** The boards of the project: where their cards go, by lane or by column. */
const BOARDS = [
  { board: "backlog", format: "kanban", types: ["story", "task", "task", "blocker"], lanes: ["todo", "doing", "done"] },
  { board: "sprint", format: "kanban", types: ["task"], lanes: ["todo", "doing", "done"] },
  { board: "flow", format: "flow", types: ["action", "decision", "outcome"] },
  { board: "storming", format: "event-storming", types: ["event", "command", "actor", "policy"], cols: 16 },
  { board: "retro", format: "retro", types: ["point", "action"], lanes: ["went-well", "went-badly", "try"] },
] as const;
type Shape = (typeof BOARDS)[number];

const WORDS =
  "card board lane note link move import export page agent human session turn hook trace replay digest render cache index budget scroll panel journal event story task test review merge".split(
    " ",
  );
const TOOLS = ["Bash", "Read", "Edit", "Grep", "Write"];
const SESSIONS = ["bench-s1", "bench-s2", "bench-s3", "bench-s4"];
const T0 = Date.UTC(2026, 10, 1);

/** mulberry32: small, fast, and the same numbers for the same seed everywhere. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Maker {
  private readonly next: () => number;
  private tick = 0;
  private call = 0;
  readonly hub = new Hub(memoryJournal(), () => new Date(T0 + this.tick++ * 700));
  count = 0;

  constructor(seed: number) {
    this.next = random(seed);
  }

  int(n: number): number {
    return Math.floor(this.next() * n);
  }
  pick<T>(items: readonly T[]): T {
    return items[this.int(items.length)] as T;
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  words(n: number): string {
    return Array.from({ length: n }, () => this.pick(WORDS)).join(" ");
  }

  /** Sends the commands; one the domain refuses is a gesture that did not happen, as in the page. */
  send(commands: Command[], ctx: Context): void {
    try {
      this.count += this.hub.dispatch(commands, ctx).events.length;
    } catch (error) {
      if (!(error instanceof CommandError)) throw error;
    }
  }

  board(shape: Shape): Board {
    return this.hub.workspace.boards.find((b) => b.id === shape.board) as Board;
  }

  /** Where a card goes on this board: a lane, a column, or where its links put it. */
  spot(shape: Shape): { lane?: string; col?: number } {
    if ("lanes" in shape) return { lane: this.pick(shape.lanes) };
    return "cols" in shape ? { col: this.int(shape.cols) } : {};
  }

  /** One gesture on a board, as an agent or the human makes them, most often a card added or moved. */
  gesture(): Command {
    const shape = this.pick(BOARDS);
    const { board } = shape;
    const { elements, notes } = this.board(shape);
    const card = elements.length > 0 ? this.pick(elements).id : undefined;
    const roll = this.next();
    if (card === undefined || roll < 0.3)
      return { kind: "add", board, type: this.pick(shape.types), label: this.words(3), ...this.spot(shape) };
    if (roll < 0.55) return { kind: "move", board, id: card, ...this.spot(shape) };
    if (roll < 0.65) return { kind: "annotate", board, id: card, detail: this.words(25) };
    if (roll < 0.7) return { kind: "rename", board, id: card, label: this.words(3) };
    if (roll < 0.75) return { kind: "label", board, id: card, labels: [`prio:${this.pick(["haute", "basse"])}`] };
    if (roll < 0.85) return { kind: "link", board, src: card, dst: this.pick(elements).id };
    const open = notes.filter((n) => !n.resolved && n.thread === undefined);
    if (roll < 0.93 || open.length === 0) return { kind: "note", board, text: this.words(12), target: card };
    if (roll < 0.97) return { kind: "reply", board, to: this.pick(open).id, text: this.words(10) };
    return { kind: "resolve", board, id: this.pick(open).id };
  }

  /** A turn of an agent session: its prompt, its tool calls, a few gestures on the boards. */
  turn(session: string): void {
    const ctx: Context = { actor: "agent", session };
    this.send([{ kind: "prompt", text: this.words(15) }], ctx);
    const calls = 3 + this.int(18);
    for (let i = 0; i < calls; i++) {
      const call = `toolu_bench_${String(++this.call).padStart(8, "0")}`;
      const tool = this.pick(TOOLS);
      this.send([{ kind: "tool-start", call, tool, summary: this.words(8) }], ctx);
      this.send([{ kind: "tool-finish", call, ok: !this.chance(0.05) }], ctx);
      if (this.chance(0.25)) this.send([this.gesture()], ctx);
    }
    this.send([{ kind: "turn-end", reply: this.words(20) }], ctx);
  }

  /** The boards, and each session started once. */
  open(): void {
    for (const { board, format } of BOARDS)
      this.send([{ kind: "create-board", board, title: board, format }], { actor: "human" });
    for (const session of SESSIONS)
      this.send([{ kind: "session-start", cwd: "/bench/project" }], { actor: "agent", session });
  }
}

/** The events of a synthetic project, exactly `events` of them: any prefix of a journal replays. */
export function benchJournal({ events, seed }: BenchOptions): Recorded[] {
  const maker = new Maker(seed);
  maker.open();
  while (maker.count < events) {
    maker.turn(maker.pick(SESSIONS));
    for (let i = maker.int(4); i > 0; i--) maker.send([maker.gesture()], { actor: "human" });
  }
  return maker.hub.eventsAfter(0).slice(0, events);
}

/**
 * Writes the journal of a project kept in the test `home`, whole, in place of
 * any journal written there before; refuses the user's own home.
 */
export function writeBenchJournal(home: string, options: BenchOptions): { root: string; dir: string } {
  if (real(home) === real(join(homedir(), ".sideco")))
    throw new Error(`${home} is the user's own home of Sideco: give a test home`);
  mkdirSync(join(home, "bench-project"), { recursive: true });
  // Kept by its real path, as a companion started in it looks it up: /tmp is /private/tmp on macOS.
  const root = real(join(home, "bench-project"));
  const dir = register(root, home);
  for (const file of JOURNAL_FILES) rmSync(join(dir, file), { force: true });
  openJournal(dir).append(benchJournal(options));
  return { root, dir };
}

function flag(args: string[], name: string, fallback: number): number {
  const at = args.indexOf(`--${name}`);
  const value = at === -1 ? fallback : Number(args[at + 1]);
  if (!Number.isInteger(value) || value <= 0) throw new Error(`--${name} takes a whole number above zero`);
  return value;
}

if (import.meta.main) {
  const home = process.env.SIDECO_HOME;
  if (!home) throw new Error("set SIDECO_HOME to a test home: this script never writes to ~/.sideco");
  const args = process.argv.slice(2);
  const options = { events: flag(args, "events", 100_000), seed: flag(args, "seed", 1) };
  const { root, dir } = writeBenchJournal(home, options);
  console.log(`${options.events} events, seed ${options.seed}: ${dir}`);
  console.log(`open it: cd ${root} && SIDECO_HOME=${home} sideco serve --port 4797`);
}
