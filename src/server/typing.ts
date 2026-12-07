/**
 * Where the human is writing in the page (T449): a reply, a note, a card's
 * detail or title. The page says it as the words begin and as they end; the
 * agent is told it, and does not close a thread under them. It passes, as the
 * focus of the page does: nothing of it enters the journal.
 */
import { shown } from "../domain/command-fields.ts";
import { type Command, CommandError } from "../domain/commands.ts";
import type { Actor, SidecoEvent } from "../domain/events.ts";
import { WRITING_KINDS, type Writing, type WritingKind, writingKey } from "../domain/writing.ts";

/**
 * A tab that said nothing for this long is no longer writing: the page says the
 * end after 30 s without a key, and repeats the start while the keys go on. A tab
 * closed in the middle says nothing at all.
 */
export const WRITING_MS = 40_000;

/** The longest a tab's id, a board's or a card's, is kept. */
export const LONGEST = 200;

/** What a page sent, checked: undefined when it does not say where. */
export function writingOf(raw: unknown, who?: string): Writing | undefined {
  const body = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const what = WRITING_KINDS.find((k) => k === body.what);
  if (typeof body.board !== "string" || body.board === "" || !what) return undefined;
  // Said back to the agent: what would hide or turn it goes, as from any text (T544).
  const board = shown(body.board.slice(0, LONGEST));
  const on = typeof body.on === "string" && body.on !== "" ? shown(body.on.slice(0, LONGEST)) : undefined;
  return { board, what, ...(on ? { on } : {}), ...(who ? { who } : {}) };
}

const said: Record<WritingKind, (on: string | undefined) => string> = {
  reply: (on) => `a reply on ${on}`,
  note: (on) => (on ? `a note on ${on}` : "a note"),
  detail: (on) => `the detail of ${on}`,
  title: (on) => `the title of ${on}`,
};

/** One place written at, as the agent reads it: "a reply on N349". */
export const sayWriting = (w: Writing): string => said[w.what](w.on);

/** The tabs kept writing at once: past them, the oldest is forgotten (T542). A page says it again as it types. */
export const TYPING_KEPT = 1000;

export class Typing {
  private readonly at = new Map<string, { where: Writing; until: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  /** `tab` writes at `where` from now on; undefined, it writes no more. The stale are forgotten here too (T542). */
  set(tab: string, where: Writing | undefined): void {
    const now = this.now();
    for (const [kept, { until }] of this.at) if (until < now) this.at.delete(kept);
    this.at.delete(tab);
    if (!where) return;
    this.at.set(tab, { where, until: now + WRITING_MS });
    if (this.at.size > TYPING_KEPT) this.at.delete(this.at.keys().next().value ?? "");
  }

  /** How many tabs are kept writing. */
  get size(): number {
    return this.at.size;
  }

  /** Everything being written now, each place once. */
  current(): Writing[] {
    const now = this.now();
    const seen = new Map<string, Writing>();
    for (const [tab, { where, until }] of this.at) {
      if (until < now) this.at.delete(tab);
      else seen.set(writingKey(where), where);
    }
    return [...seen.values()];
  }

  /** Where the human writes on the card or in the thread `id` of `board`, if they do. */
  on(board: string, id: string): Writing | undefined {
    return this.current().find((w) => w.board === board && w.on === id && w.what !== "note");
  }

  /**
   * The agent's command, against what the human writes: a thread they reply in is refused closing,
   * a card they write on goes on with the warning returned. The human's own commands go as they are.
   */
  guard(actor: Actor, command: Command, events: readonly SidecoEvent[]): string | undefined {
    if (actor !== "agent") return undefined;
    const under = closingUnder(this, events);
    if (under) throw new CommandError(under);
    return changingUnder(this, command);
  }

  /** The line `sideco changes` adds: empty when the human writes nowhere. */
  line(): string {
    const all = this.current();
    if (all.length === 0) return "";
    return `the human is writing: ${all.map((w) => `${sayWriting(w)} (board ${w.board}${w.who ? `, by ${w.who}` : ""})`).join(", ")}`;
  }
}

/** Why the agent may not close a thread now: the human writes a reply in it. */
function closingUnder(typing: Typing, events: readonly SidecoEvent[]): string | undefined {
  for (const event of events) {
    if (event.event !== "NoteResolved" || typing.on(event.board, event.id)?.what !== "reply") continue;
    return `the human is writing a reply on ${event.id} in the page: reply in the thread, and resolve it later`;
  }
  return undefined;
}

/** The warning a change to a card the human writes on comes with: it goes through, and they are told nothing. */
function changingUnder(typing: Typing, command: Command): string | undefined {
  if (command.kind !== "rename" && command.kind !== "remove" && command.kind !== "annotate") return undefined;
  const writing = typing.on(command.board, command.id);
  return writing
    ? `the human is writing ${sayWriting(writing)} in the page: they may write over this`
    : undefined;
}
