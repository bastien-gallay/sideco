/**
 * The Notes tab's discussions (out of main.ts, T448): each thread with its
 * notes and the field to answer it, the new note's field, and the closed
 * discussions kept within reach. What is typed is kept per discussion, so a
 * repaint, Claude answering meanwhile, does not take it.
 */
import type { Command } from "../domain/commands.ts";
import type { Discussion } from "./discussions.ts";
import { h, region } from "./dom.ts";
import { Drafts } from "./drafts.ts";
import { HELD_WORDS } from "./held-words.ts";
import { locale, t } from "./locale.ts";
import { wordsField } from "./message-field.ts";
import { answerPlaceholder, notesKeys, withChord } from "./notes-chords.ts";
import { resolveAllButton } from "./notes-resolve-all.ts";
import { awaitsFor } from "./owners-words.ts";
import { readerNow } from "./reader.ts";
import { send, sendTogether } from "./store.ts";
import { filterBar, firstFilter, type NotesFilter, shows, threadLine } from "./thread-line.ts";
import { noteItem } from "./thread-note.ts";
import { pointing } from "./thread-reveal.ts";

export interface NotesModel {
  board: string | undefined;
  live: boolean;
  /** The selected card: its discussions stand out. */
  selected: string | null;
  threads: Discussion[];
  /** Closed, kept within reach: what was decided stays readable. */
  resolved: Discussion[];
  /** The discussions that carry a note Claude has not read. */
  unread: string[];
  /** The card whose discussions these all are, in its reading sheet (T543): no filter, a new note goes on it. */
  on?: string;
}

/** What the panel asks of the page around it. */
export interface NotesHooks {
  say(text: string): void;
  handOverAfter(sending: boolean): void;
  selectFromNotes(on: string | undefined): void;
  /** The card chosen on the board. */
  selected(): string | null;
  /** The discussion the reader points at, if any. */
  point(): Parameters<typeof pointing>[0];
}

export interface NotesPanel {
  paint(model: NotesModel): void;
  /** Opens the closed discussions, and keeps them open across repaints. */
  openResolved(): void;
  /** Opens one open discussion of a board, folding the one that was (T516). */
  open(board: string, thread: string): void;
  /** Whether a reply or a note is being typed: a reload would lose it. */
  holdsWords(): boolean;
}

/** What the list shows of a board's open discussions (T516): the filter, the discussions listed, the one open. */
interface View {
  filter: NotesFilter;
  shown: Discussion[];
  open: string | undefined;
}

/** An open thread; a closed one whose answer is still being typed; a closed one. */
type ThreadState = "open" | "held" | "closed";

/** What is typed in one discussion's field, and the closing button that says what it will do with it. */
interface Answer {
  field: HTMLTextAreaElement;
  closing: HTMLButtonElement;
  /** Sends the answer typed, if any. */
  reply(event: Event): void;
}

class Panel implements NotesPanel {
  /** The resolved discussions are open to read while the reader keeps them so: a repaint does not fold them back. */
  private resolvedOpen = false;
  /** Per board, the filter the reader chose (T516). Unset, the one that shows what waits for the reader, if any. */
  private readonly filters = new Map<string, NotesFilter>();
  /** Per board, the discussion opened by a gesture; null, the one open folded by the reader. Unset, the first shown opens. */
  private readonly opened = new Map<string, string | null>();
  /** The card selected at the last paint: another, chosen outside the list, opens its first discussion. */
  private selectedBefore: string | null = null;
  /** The last model painted: a filter or a line chosen paints it again. */
  private last: NotesModel | undefined;
  /**
   * Repaints the discussions. A reply being typed keeps the keyboard and its caret by the region's rule (T451):
   * drawn again from its draft, its field holds the same words under the same name.
   */
  readonly paint: (m: NotesModel) => void;

  constructor(
    private readonly host: HTMLElement,
    private readonly hooks: NotesHooks,
    /** Replies being typed, per discussion: they survive a repaint, such as Claude answering meanwhile. */
    private readonly drafts: Drafts,
  ) {
    // The reader's view rides with the model: a region paints again only what its model or the view changes (T516).
    const draw = region(host, ({ m, view }: { m: NotesModel; view?: View }) =>
      m.board && view ? this.content(m.board, m, view) : [],
    );
    this.paint = (m: NotesModel) => {
      this.last = m;
      draw({ m, view: m.board ? this.view(m.board, m) : undefined });
    };
  }

  open(board: string, thread: string): void {
    this.choose(() => this.opened.set(board, thread));
  }

  /** What the reader chose in the list, kept for the board, then painted. */
  private choose(change: () => void): void {
    change();
    // Painted with the card chosen now: the change may have chosen one, which the last model does not know yet.
    if (this.last) this.paint({ ...this.last, selected: this.hooks.selected() });
  }

  /** Shows a discussion's card, chosen from the list: the discussion open stays the one open. */
  private selectCard(on: string | undefined): void {
    this.hooks.selectFromNotes(on);
    // A link's discussion chooses the card it starts from: the selection read back, not guessed.
    this.selectedBefore = this.hooks.selected();
  }

  openResolved(): void {
    this.resolvedOpen = true;
    this.host.querySelector<HTMLDetailsElement>("details.resolved")?.setAttribute("open", "");
  }

  /** A reply or a note typed in a field shown: a reload keeps its words, not the reader's place in them. */
  holdsWords(): boolean {
    return [...this.host.querySelectorAll("textarea")].some((field) => field.value.trim() !== "");
  }

  private content(boardId: string, m: NotesModel, { shown, open, filter }: View): (HTMLElement | false)[] {
    // A thread closed while its answer is typed stays with the open ones, its field kept (T448).
    const held: Discussion[] = [];
    const closed: Discussion[] = [];
    for (const thread of m.resolved)
      (m.live && this.drafts.get(boardId, thread.id).trim() !== "" ? held : closed).push(thread);
    return [
      h("h2", {}, m.threads.length > 0 ? t.openNotes(m.threads.length) : t.notes),
      m.live &&
        !m.on &&
        m.threads.length > 1 &&
        resolveAllButton(boardId, m.threads.length, this.hooks.say, () => this.typedIn(boardId, m.threads)),
      m.threads.length > 0 &&
        !m.on &&
        filterBar(m.threads, filter, (f) => this.choose(() => this.filters.set(boardId, f))),
      h(
        "ul",
        { class: "note-list" },
        ...shown.map((thread) =>
          thread.id === open
            ? this.threadItem(boardId, thread, m, "open")
            : this.foldedItem(boardId, thread, m),
        ),
        ...held.map((thread) => this.threadItem(boardId, thread, m, "held")),
      ),
      m.live && this.newNote(boardId, m.on),
      closed.length > 0 && this.closed(boardId, closed, m),
      // Said where they work: in the Notes tab, not a card's sheet; not on the past, where R does nothing.
      m.live && !m.on && m.threads.length > 0 && notesKeys(),
    ];
  }

  /**
   * The open discussions the filter shows, the selected card's first; one open at most: the one the reader opened,
   * else the first shown. The open one, and one whose answer is being typed, stay whatever the filter (T516).
   */
  private view(boardId: string, m: NotesModel): View {
    if (m.selected !== this.selectedBefore) {
      this.selectedBefore = m.selected;
      // A card chosen on the board opens its first discussion, listed whatever the filter.
      const ofCard = m.threads.find((thread) => thread.on?.id === m.selected);
      if (ofCard) this.opened.set(boardId, ofCard.id);
    }
    const filter = m.on ? "all" : (this.filters.get(boardId) ?? firstFilter(m.threads));
    const first = (thread: Discussion) => (thread.on !== undefined && thread.on.id === m.selected ? 0 : 1);
    const ordered = [...m.threads].sort((a, b) => first(a) - first(b));
    const chosen = this.opened.get(boardId);
    const typed = (thread: Discussion) => this.drafts.get(boardId, thread.id).trim() !== "";
    const shown = ordered.filter((thread) => shows(filter, thread) || thread.id === chosen || typed(thread));
    const open =
      chosen === null ? undefined : shown.some((thread) => thread.id === chosen) ? chosen : shown[0]?.id;
    return { shown, open, filter };
  }

  /** A discussion folded to its line: a click opens it, and shows its card. */
  private foldedItem(boardId: string, thread: Discussion, m: NotesModel): HTMLElement {
    const on = thread.on;
    return h(
      "li",
      {
        class: ["thread", "is-folded", on && on.id === m.selected && "is-current"].filter(Boolean).join(" "),
        "data-thread": thread.id,
        "data-on": on?.id,
        // Its anchor, which goTo follows, is in the Notes tab only: a card's sheet lists the same discussions.
        id: m.on ? undefined : `thread-${thread.id}`,
        ...pointing(this.hooks.point(), thread.id, false, on?.id),
      },
      threadLine(thread, false, () =>
        this.choose(() => {
          this.opened.set(boardId, thread.id);
          if (on?.label !== undefined) this.selectCard(on.id);
        }),
      ),
    );
  }

  /** A field whose words are kept as a draft of `thread`, on `board`, until sent. */
  private field(board: string, thread: string, attrs: Record<string, string>, typed?: () => void) {
    return {
      forget: () => this.drafts.delete(board, thread),
      field: wordsField(
        attrs,
        this.drafts.get(board, thread),
        (words) => {
          this.drafts.set(board, thread, words);
          typed?.();
        },
        this.hooks.handOverAfter,
        this.hooks.say,
      ),
    };
  }

  private newNote(boardId: string, on?: string): HTMLElement {
    const { forget, field } = this.field(boardId, on ? `new-${on}` : "new", {
      name: "note",
      placeholder: t.notePlaceholder,
      "aria-label": t.newNote,
      // The card its note goes on, which Claude is told while it is written (T552).
      ...(on && { "data-on": on }),
    });
    const add = (event: Event): void => {
      event.preventDefault();
      const text = field.value.trim();
      if (text) void send({ kind: "note", board: boardId, text, ...(on && { target: on }) });
      field.value = "";
      forget();
    };
    return h(
      "form",
      { class: "note-form", onsubmit: add },
      field,
      h("button", { type: "submit", class: "quiet" }, t.addNote),
    );
  }

  /** The answers typed in these threads and not sent, as replies, their fields emptied. */
  private typedIn(boardId: string, threads: Discussion[]): Command[] {
    return threads.flatMap((thread) => {
      const text = this.drafts.get(boardId, thread.id).trim();
      this.drafts.delete(boardId, thread.id);
      return text ? [{ kind: "reply" as const, board: boardId, to: thread.id, text }] : [];
    });
  }

  private closed(boardId: string, threads: Discussion[], m: NotesModel): HTMLElement {
    return h(
      "details",
      {
        class: "resolved",
        open: this.resolvedOpen,
        ontoggle: (event: Event) => {
          this.resolvedOpen = (event.target as HTMLDetailsElement).open;
        },
      },
      h("summary", {}, t.resolvedNotes(threads.length)),
      h(
        "ul",
        { class: "note-list" },
        ...threads.map((thread) => this.threadItem(boardId, thread, { ...m, live: false }, "closed")),
      ),
    );
  }

  /** The field that answers a discussion, and its closing button, which says what it will do with the words in it. */
  private answer(boardId: string, thread: Discussion, state: ThreadState, keyed: boolean): Answer {
    // Named by its thread as its line is, a resolved thread's title aside: a repaint gives it the keyboard (T711).
    const closing = h("button", {
      type: "button",
      class: "quiet thread-resolve",
      "data-focus": `thread-resolve-${thread.id}`,
    }) as HTMLButtonElement;
    const offer = (): void => {
      closing.textContent = field.value.trim() ? t.replyAndResolve : t.resolve;
      // Its chord said on it where the answer takes Alt+Enter: the Notes tab, an open thread (S531).
      if (keyed) closing.title = withChord(closing.textContent);
    };
    const { forget, field } = this.field(
      boardId,
      thread.id,
      {
        name: `reply-${thread.id}`,
        placeholder: answerPlaceholder(keyed),
        "aria-label": t.replyTo(thread.id),
        ...(keyed ? { "aria-keyshortcuts": "Alt+Enter" } : {}),
      },
      () => offer(),
    );
    offer();
    /** The answer being typed, taken out of the field: said once, by whoever asks for it; a closed thread opened again first (T448). */
    const typed = (): Command[] => {
      const text = field.value.trim();
      field.value = "";
      forget();
      if (!text) return [];
      const reply: Command = { kind: "reply", board: boardId, to: thread.id, text };
      return state === "held" ? [{ kind: "unresolve", board: boardId, id: thread.id }, reply] : [reply];
    };
    // Answering a note shows its card, as its title does: the keyboard stays in the answer.
    const on = thread.on;
    field.addEventListener("focus", () => {
      // The discussion being answered stays the one open, and listed, even once its answer moves it out of the filter.
      if (state === "open") this.opened.set(boardId, thread.id);
      if (on?.label !== undefined && this.hooks.selected() !== on.id) this.selectCard(on.id);
    });
    // What is typed, then what follows it, as one gesture that one undo takes back: a closed thread
    // opened to answer it (T453), Reply and resolve (T454).
    const say = (...then: Command[]): void => {
      const saying = [...typed(), ...then];
      if (saying.length > 0) void sendTogether(saying);
    };
    // Closing with an answer still in the field says it first: nothing typed is lost.
    closing.onclick = () => say({ kind: "resolve", board: boardId, id: thread.id });
    const reply = (event: Event): void => {
      event.preventDefault();
      say();
    };
    return { field, closing, reply };
  }

  private threadItem(boardId: string, thread: Discussion, m: NotesModel, state: ThreadState): HTMLElement {
    const on = thread.on;
    const resolved = state !== "open";
    const { field, closing, reply } = this.answer(boardId, thread, state, !m.on && state === "open");
    return h(
      "li",
      {
        class: ["thread", on && on.id === m.selected && "is-current", state === "held" && "is-held"]
          .filter(Boolean)
          .join(" "),
        // A resolved discussion is named apart: what speaks of an open one never lands on a closed one.
        [resolved ? "data-resolved" : "data-thread"]: thread.id,
        "data-on": on?.id,
        // Its anchor, which goTo follows, is in the Notes tab only: a card's sheet lists the same discussions.
        id: m.on ? undefined : `thread-${thread.id}`,
        ...pointing(this.hooks.point(), thread.id, resolved, on?.id),
      },
      state === "open" && threadLine(thread, true, () => this.choose(() => this.opened.set(boardId, null))),
      this.cardOf(thread, state !== "closed"),
      h("ol", { class: "thread-notes" }, ...thread.notes.map(noteItem)),
      m.unread.includes(thread.id) && h("p", { class: "thread-unread" }, t.unread),
      m.live &&
        h(
          "form",
          { class: "thread-reply", onsubmit: reply },
          field,
          h("button", { type: "submit", class: "quiet", "data-focus": `thread-reply-${thread.id}` }, t.reply),
        ),
      state === "held" &&
        h("p", { class: "thread-held", role: "status" }, HELD_WORDS[locale].closedWhileTyping),
      !resolved &&
        h(
          "div",
          { class: "thread-foot" },
          h(
            "span",
            { class: `thread-waits waits-${thread.waits}` },
            thread.waits === "you" ? awaitsFor(locale, readerNow(), t.waits.you) : t.waits.claude,
          ),
          m.live && closing,
        ),
    );
  }

  /** The card a discussion is on, or the whole board: a button that shows it. */
  private cardOf(thread: Discussion, keyed: boolean): HTMLElement {
    const on = thread.on;
    return h(
      "button",
      {
        type: "button",
        class: "thread-on",
        "data-focus": keyed ? `thread-on-${thread.id}` : undefined,
        disabled: on?.label === undefined,
        title: on?.label === undefined ? undefined : t.showCard(on.id),
        onclick: () => this.selectCard(on?.id),
      },
      on ? (on.label === undefined ? t.cardGone(on.id) : `${on.id} · ${on.label}`) : t.wholeBoard,
    );
  }
}

export const mountNotes = (host: HTMLElement, hooks: NotesHooks, drafts = new Drafts()): NotesPanel =>
  new Panel(host, hooks, drafts);
