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
import { awaitsFor } from "./owners-words.ts";
import { readerNow } from "./reader.ts";
import { send, sendTogether } from "./store.ts";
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
  /** Whether a reply or a note is being typed: a reload would lose it. */
  holdsWords(): boolean;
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
  /** Replies being typed, per discussion: they survive a repaint, such as Claude answering meanwhile. */
  private readonly drafts = new Drafts();
  /** The resolved discussions are open to read while the reader keeps them so: a repaint does not fold them back. */
  private resolvedOpen = false;
  /**
   * Repaints the discussions. A reply being typed keeps the keyboard and its caret by the region's rule (T451):
   * drawn again from its draft, its field holds the same words under the same name.
   */
  readonly paint: (m: NotesModel) => void;

  constructor(
    private readonly host: HTMLElement,
    private readonly hooks: NotesHooks,
  ) {
    this.paint = region(host, (m: NotesModel) => (m.board ? this.content(m.board, m) : []));
  }

  openResolved(): void {
    this.resolvedOpen = true;
    this.host.querySelector<HTMLDetailsElement>("details.resolved")?.setAttribute("open", "");
  }

  /** A reply or a note typed in a field shown: a reload keeps its words, not the reader's place in them. */
  holdsWords(): boolean {
    return [...this.host.querySelectorAll("textarea")].some((field) => field.value.trim() !== "");
  }

  private content(boardId: string, m: NotesModel): (HTMLElement | false)[] {
    // A thread closed while its answer is typed stays with the open ones, its field kept (T448).
    const held: Discussion[] = [];
    const closed: Discussion[] = [];
    for (const thread of m.resolved)
      (m.live && this.drafts.get(boardId, thread.id).trim() !== "" ? held : closed).push(thread);
    return [
      h("h2", {}, m.threads.length > 0 ? t.openNotes(m.threads.length) : t.notes),
      h(
        "ul",
        { class: "note-list" },
        ...m.threads.map((thread) => this.threadItem(boardId, thread, m, "open")),
        ...held.map((thread) => this.threadItem(boardId, thread, m, "held")),
      ),
      m.live && this.newNote(boardId),
      closed.length > 0 && this.closed(boardId, closed, m),
    ];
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

  private newNote(boardId: string): HTMLElement {
    const { forget, field } = this.field(boardId, "new", {
      name: "note",
      placeholder: t.notePlaceholder,
      "aria-label": t.newNote,
    });
    const add = (event: Event): void => {
      event.preventDefault();
      const text = field.value.trim();
      if (text) void send({ kind: "note", board: boardId, text });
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
  private answer(boardId: string, thread: Discussion, state: ThreadState): Answer {
    const closing = h("button", { type: "button", class: "quiet thread-resolve" }) as HTMLButtonElement;
    const offer = (): void => {
      closing.textContent = field.value.trim() ? t.replyAndResolve : t.resolve;
    };
    const { forget, field } = this.field(
      boardId,
      thread.id,
      { name: `reply-${thread.id}`, placeholder: t.replyPlaceholder, "aria-label": t.replyTo(thread.id) },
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
      if (on?.label !== undefined && this.hooks.selected() !== on.id) this.hooks.selectFromNotes(on.id);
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
    const { field, closing, reply } = this.answer(boardId, thread, state);
    return h(
      "li",
      {
        class: ["thread", on && on.id === m.selected && "is-current", state === "held" && "is-held"]
          .filter(Boolean)
          .join(" "),
        // A resolved discussion is named apart: what speaks of an open one never lands on a closed one.
        [resolved ? "data-resolved" : "data-thread"]: thread.id,
        "data-on": on?.id,
        id: `thread-${thread.id}`,
        ...pointing(this.hooks.point(), thread.id, resolved, on?.id),
      },
      this.cardOf(thread),
      h("ol", { class: "thread-notes" }, ...thread.notes.map(noteItem)),
      m.unread.includes(thread.id) && h("p", { class: "thread-unread" }, t.unread),
      m.live &&
        h(
          "form",
          { class: "thread-reply", onsubmit: reply },
          field,
          h("button", { type: "submit", class: "quiet" }, t.reply),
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
  private cardOf(thread: Discussion): HTMLElement {
    const on = thread.on;
    return h(
      "button",
      {
        type: "button",
        class: "thread-on",
        disabled: on?.label === undefined,
        title: on?.label === undefined ? undefined : t.showCard(on.id),
        onclick: () => this.hooks.selectFromNotes(on?.id),
      },
      on ? (on.label === undefined ? t.cardGone(on.id) : `${on.id} · ${on.label}`) : t.wholeBoard,
    );
  }
}

export const mountNotes = (host: HTMLElement, hooks: NotesHooks): NotesPanel => new Panel(host, hooks);
