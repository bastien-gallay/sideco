/**
 * The single writer. The hub owns the journal and its projection, turns batches
 * of commands into recorded events, and tells subscribers about each one.
 * No HTTP here: the server and the tests drive it the same way.
 */

import { type Aliases, bindAlias, resolveAliases } from "../domain/aliases.ts";
import { betweenFrames } from "../domain/between.ts";
import { type Command, CommandError } from "../domain/commands.ts";
import { type Context, decide } from "../domain/decide.ts";
import type { Changes } from "../domain/digest.ts";
import { Readings } from "../domain/digest-cache.ts";
import type { Recorded, SidecoEvent } from "../domain/events.ts";
import { citedIn, filesAt } from "../domain/files-at.ts";
import { nearFolders } from "../domain/folders.ts";
import { versionMark } from "../domain/journal-version.ts";
import { grownFrom } from "../domain/level-two.ts";
import { forPage, type Opening, RECENT_EVENTS, recentFrom } from "../domain/opening.ts";
import { concerns, forThePage, forTheTrace, sessionReader } from "../domain/sessions.ts";
import { apply, findSession, replay, type Turn, type Workspace } from "../domain/workspace.ts";
import type { LinkCheck } from "./dead-links.ts";
import { Guide } from "./go.ts";
import { Typing } from "./typing.ts";

/**
 * The port the hub keeps its events through: everything recorded so far, in
 * order, and a way to add more. The file on disk and the memory of the tests
 * implement it.
 */
export interface Journal {
  load(): Recorded[];
  append(events: readonly Recorded[]): void;
  /** The folder it is kept in, whose `files/` keeps the images of the details (T345); none in memory. */
  readonly dir?: string;
  /** Past its cap, rewrites the session trace with only the lines `keep` keeps: true if it did (T570). */
  trim?(keep: (event: Recorded) => boolean): boolean;
}

export interface Dispatched {
  events: Recorded[];
  /** One entry per command: the id it minted, if it minted one. */
  minted: (string | undefined)[];
  /** What the agent is warned of: a card changed while the human writes on it (T449). */
  warnings: string[];
}

export type WaitOutcome = "passed" | "timeout" | "released";

/** Why the workspace a batch turns `before` into is refused, if it is (T497). */
export type Within = (before: Workspace, after: Workspace) => string | undefined;

export class BatchError extends CommandError {
  constructor(
    message: string,
    readonly index: number,
  ) {
    super(message);
  }
}

/** Runs what one command of a batch asks for; a refusal then says which command it was. */
export function atCommand<T>(index: number, step: () => T): T {
  try {
    return step();
  } catch (error) {
    if (error instanceof CommandError) throw new BatchError(error.message, index);
    throw error;
  }
}

/** Told each batch at once: the page applies it whole, then paints once (T380). */
type Listener = (events: readonly Recorded[]) => void;

/**
 * The events of a command in a batch sent as one gesture (S333): the first is
 * joined to the command before it when both are on one board, so one undo
 * takes back the commands that follow each other on a board. An undo or a redo
 * is a gesture of its own.
 */
function asGesture(ctx: Context, before: Recorded | undefined, events: SidecoEvent[]): SidecoEvent[] {
  const [first, ...rest] = events;
  if (!ctx.together || !first || !before || !("board" in before) || !("board" in first)) return events;
  if ("undoes" in first || "redoes" in first || before.board !== first.board) return events;
  return [{ ...first, joined: true } as SidecoEvent, ...rest];
}

/**
 * What a batch is told from the workspace before it, as the hub must read it before a single command applies:
 * a folder nearly one there (T688), a card put on a link between two frames (T685).
 */
const askedBefore = (ws: Workspace, commands: readonly Command[]): string[] => [
  ...nearFolders(ws, commands),
  ...betweenFrames(ws, commands),
];

/** A board grown from a context (T607): made, then filled. */
const grows = (command: Command | undefined): boolean =>
  command?.kind === "create-board" && command.from !== undefined;

interface Grown {
  given: Command;
  command: Command;
  index: number;
  /** The context it is decided in: the copy of a board grown from a context joins the board, one gesture. */
  at: Context;
}

/**
 * Each command of a batch as it is decided, its `@names` resolved: a board grown from a context is the board, then
 * the copy, read on the draft as the batch reaches it, so a context made earlier in the batch is there (T607).
 * `step` says whether to go on: once a command is refused, the next ones are not even grown.
 */
function eachGrown(
  commands: readonly Command[],
  draft: Workspace,
  ctx: Context,
  resolve: (command: Command) => Command,
  step: (grown: Grown) => boolean,
): void {
  for (const [index, given] of commands.entries()) {
    const resolved = atCommand(index, () => resolve(given));
    const parts = atCommand(index, () => grownFrom(draft, resolved)) ?? [resolved];
    for (const [part, command] of parts.entries())
      if (!step({ given, command, index, at: part === 0 ? ctx : { ...ctx, together: true } })) return;
  }
}

export class Hub {
  /** This run of the companion. A page that meets another run starts over from the journal. */
  readonly run: string = crypto.randomUUID();
  /** The open pages a link sends to a card (T378). */
  readonly guide = new Guide();
  /** Where the human is writing in the page: told to the agent, never journaled (T449). */
  readonly typing = new Typing();
  /** What each session is told, kept from one hook to the next (T654). */
  private readonly readings = new Readings(4);
  readonly events: Recorded[];
  workspace: Workspace;
  private readonly listeners = new Set<Listener>();
  /** What hears the events without being a page: an MCP relay telling its client the cards changed (T563). */
  private readonly hearers = new Set<Listener>();
  private readonly presenceListeners = new Set<(listening: string[]) => void>();
  private readonly waiters = new Map<string, (outcome: WaitOutcome) => void>();
  private readonly closers = new Set<() => void>();
  /** Put aside by a reset: its journal is no longer the space's, it writes nothing more (T498). */
  private closed = false;

  constructor(
    private readonly journal: Journal,
    private readonly now: () => Date = () => new Date(),
    /** What a batch's writer is warned of once it is written: a link the page cannot open (T594). */
    private readonly check: LinkCheck = () => [],
  ) {
    this.events = journal.load();
    this.workspace = replay(this.events);
    // The tools of the turns no page shows weigh four fifths of a long trace: they go at a start (T570).
    const kept = forTheTrace(this.workspace, this.events);
    if (this.events.some((e) => !kept(e)) && journal.trim?.(kept)) {
      this.events = this.events.filter(kept);
      this.workspace = replay(this.events);
    }
  }

  /**
   * All the commands, or none: a batch that fails midway leaves no trace.
   * `within` says why the workspace the batch leads to is refused, if it is: then nothing is written (T497).
   */
  dispatch(commands: readonly Command[], ctx: Context, within?: Within): Dispatched {
    if (this.closed) throw new BatchError("this space was reopened meanwhile: send it again", 0);
    // Weighed whole, a batch of one is drafted too; so is a board grown from a context, made then filled (T607).
    const single = commands.length === 1 && !within && !grows(commands[0]);
    const draft = single ? this.workspace : structuredClone(this.workspace);
    const staged: Recorded[] = [];
    const minted: (string | undefined)[] = [];
    // Read here, before a batch of one is applied to the workspace.
    const warnings = askedBefore(this.workspace, commands);
    const ts = this.now().toISOString();
    let aliases: Aliases = new Map();
    // The first write on a board says how the journal reads from there (T464): a link is a link.
    const mark = versionMark(this.workspace, commands);
    if (mark) {
      const marked = this.stamp(mark, { actor: "system" }, ts, this.workspace.seq + 1);
      staged.push(marked);
      // Alone, it is applied with the rest once the journal holds it: a refusal leaves no version unwritten.
      if (!single) apply(draft, marked);
    }

    let refusal: BatchError | undefined;
    const resolve = (command: Command): Command => resolveAliases(command, aliases);
    eachGrown(commands, draft, ctx, resolve, ({ given, command, index, at }) => {
      // An image an agent read at its path under the data folder is kept as the page cites it (T422).
      const decision = atCommand(index, () => decide(draft, citedIn(command, this.dataDir), at));
      // A thread the human is replying in stays open under their words; a card they write on, the agent is warned.
      const warning = atCommand(index, () => this.typing.guard(ctx.actor, command, decision.events));
      if (warning) warnings.push(warning);
      // A refused undo is recorded alone: in a batch, the batch is refused and leaves no trace.
      if (decision.refused) {
        refusal = new BatchError(decision.refused, index);
        if (!single) return false;
      }
      aliases = bindAlias(aliases, given, decision.minted);
      // One id a command: a board grown from a context, which mints none, says its copies'.
      minted[index] ??= decision.minted;
      for (const event of asGesture(at, staged.at(-1), decision.events)) {
        const recorded = this.stamp(event, at, ts, this.workspace.seq + staged.length + 1);
        staged.push(recorded);
        if (!single) apply(draft, recorded);
      }
      return refusal === undefined;
    });

    if (refusal && !single) throw refusal;
    const over = within?.(this.workspace, draft);
    if (over) throw new BatchError(over, commands.length - 1);
    this.journal.append(staged);
    if (single) for (const event of staged) apply(this.workspace, event);
    else this.workspace = draft;
    this.events.push(...staged);
    this.announce(staged);
    if (refusal) throw refusal;
    return { events: staged, minted, warnings: [...warnings, ...this.deadLinks(commands, ctx)] };
  }

  /** The links the agent's batch cites that the page cannot open, read as the batch was kept (T594); the human's page draws its own. */
  private deadLinks(commands: readonly Command[], ctx: Context): string[] {
    if (ctx.actor !== "agent") return [];
    return this.check(
      commands.map((command) => citedIn(command, this.dataDir)),
      this.workspace,
    );
  }

  private stamp(event: SidecoEvent, ctx: Context, ts: string, seq: number): Recorded {
    const { actor, session, author } = ctx;
    return { seq, ts, actor, ...(session ? { session } : {}), ...(author ? { author } : {}), ...event };
  }

  private announce(events: readonly Recorded[]): void {
    if (events.length === 0) return;
    for (const listener of [...this.listeners, ...this.hearers]) listener(events);
    for (const event of events) this.settleOn(event);
  }

  /** A waiting agent is freed by the hand-over meant for it, or by its own next prompt. */
  private settleOn(event: Recorded): void {
    if (event.event === "TurnPassed" && event.to === "agent")
      for (const session of [...this.waiters.keys()])
        if (isFor(this.workspace, session, event.board, event.target)) this.settle(session, "passed");
    const movedOn = event.event === "PromptSubmitted" || event.event === "SessionEnded";
    if (movedOn && event.session) this.settle(event.session, "released");
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Hears the events as a page does, but is not counted as one: no human is behind it (T563). */
  hear(listener: Listener): () => void {
    this.hearers.add(listener);
    return () => this.hearers.delete(listener);
  }

  /** Calls `closer` once this hub is closed, another put in its place (T498). */
  whenClosed(closer: () => void): () => void {
    this.closers.add(closer);
    return () => this.closers.delete(closer);
  }

  /** Lets go of whoever follows this hub: its streams end, its waits are released (T498). */
  close(): void {
    this.closed = true;
    for (const session of [...this.waiters.keys()]) this.settle(session, "released");
    for (const closer of [...this.closers]) closer();
    this.closers.clear();
  }

  /** How many pages follow the journal right now: the humans who could hand a turn over. */
  get watching(): number {
    return this.listeners.size;
  }

  eventsAfter(seq: number): Recorded[] {
    const first = this.events.findIndex((e) => e.seq > seq);
    return first === -1 ? [] : this.events.slice(first);
  }

  /** What a page that has folded up to `seq` is sent to catch up: the old tools left out. */
  pageEventsAfter(seq: number): Recorded[] {
    return this.eventsAfter(seq).filter(forThePage(this.workspace));
  }

  /** What a page opens on: the workspace as it stands, and only the recent events (see opening.ts). */
  opening(keep = RECENT_EVENTS): Opening {
    const from = recentFrom(this.workspace, this.now().getTime(), keep);
    return { workspace: forPage(this.workspace), from, events: this.pageEventsAfter(from) };
  }

  /** The events a page opened without, up to `seq`: its history, when it asks for it. */
  pageEventsUpTo(seq: number): Recorded[] {
    const end = this.events.findIndex((e) => e.seq > seq);
    return (end === -1 ? this.events : this.events.slice(0, end)).filter(forThePage(this.workspace));
  }

  /** The journal's folder, whose `files/` keeps the images of the details (T345); none in memory. */
  get dataDir(): string | undefined {
    return this.journal.dir;
  }

  /**
   * What the human changed that `session` has not been told yet, and a hand-over to it from another session,
   * which the human's digest leaves out (T387); `ack` records that it now has been told.
   */
  changesFor(session: string, ack: boolean): Changes & { writing?: string } {
    const after = findSession(this.workspace, session)?.deliveredUpTo ?? 0;
    const human = this.readings.changes(this.events, after, sessionReader(this.workspace, session));
    const turn = human.passed ? undefined : this.pendingTurn(session, after);
    const told = turn ? withTurn(human, turn) : human;
    // An image a detail cites, by the path the agent reads it at (T345).
    const changes = { ...told, text: filesAt(told.text, this.dataDir) };
    if (ack && changes.text !== "")
      this.dispatch([{ kind: "delivered", upTo: changes.upTo }], { actor: "system", session });
    // Where the human is writing now: apart from the news, which it is not; a reader says it when asked (T449).
    const writing = this.typing.line();
    return writing ? { ...changes, writing } : changes;
  }

  /** Starts `session` the first time it is met, caught up: what happened before is no news to it. */
  meet(session: string, cwd: string): void {
    if (findSession(this.workspace, session)) return;
    this.dispatch([{ kind: "session-start", cwd }], { actor: "agent", session });
    this.dispatch([{ kind: "delivered", upTo: this.workspace.seq }], { actor: "system", session });
  }

  /** True when the turn was handed over to `session` and it has not been told. */
  hasPendingTurn(session: string): boolean {
    return this.pendingTurn(session, findSession(this.workspace, session)?.deliveredUpTo ?? 0) !== undefined;
  }

  private pendingTurn(session: string, after: number): Turn | undefined {
    const board = this.workspace.boards.find(
      (b) =>
        b.turn?.to === "agent" && b.turn.seq > after && isFor(this.workspace, session, b.id, b.turn.target),
    );
    return board?.turn || undefined;
  }

  /** Resolves when the human passes the turn, when the session moves on, or at the timeout. */
  waitForTurn(session: string, timeoutMs: number): Promise<WaitOutcome> {
    if (this.hasPendingTurn(session)) return Promise.resolve("passed");
    this.settle(session, "released");
    return new Promise((resolve) => {
      const timer = setTimeout(() => this.settle(session, "timeout"), timeoutMs);
      this.waiters.set(session, (outcome) => {
        clearTimeout(timer);
        resolve(outcome);
      });
      this.announcePresence();
    });
  }

  /** Gives up a wait whose caller went away. */
  abandon(session: string): void {
    this.settle(session, "released");
  }

  private settle(session: string, outcome: WaitOutcome): void {
    const waiter = this.waiters.get(session);
    if (!waiter) return;
    this.waiters.delete(session);
    waiter(outcome);
    this.announcePresence();
  }

  /** How many agent sessions are blocked waiting for the human right now. */
  get listening(): number {
    return this.waiters.size;
  }

  /** Which sessions are listening, by id. */
  get listeningSessions(): string[] {
    return [...this.waiters.keys()];
  }

  onPresence(listener: (listening: string[]) => void): () => void {
    this.presenceListeners.add(listener);
    return () => this.presenceListeners.delete(listener);
  }

  private announcePresence(): void {
    const sessions = this.listeningSessions;
    for (const listener of this.presenceListeners) listener(sessions);
  }
}

/** Whether a hand-over on `board` is for `session`: the one it names, or every session the board concerns. */
function isFor(ws: Workspace, session: string, board: string, target: string | undefined): boolean {
  return target === undefined ? concerns(ws, session, board) : target === session;
}

/** A digest that left out a hand-over another session made: it says it, so the reader is told, once. */
function withTurn(changes: Changes, turn: Turn): Changes {
  const said = turn.message
    ? `Another session passed you the turn: ${turn.message}`
    : "Another session passed you the turn.";
  return {
    ...changes,
    text: [changes.text, said].filter((part) => part !== "").join("\n"),
    passed: true,
  };
}
