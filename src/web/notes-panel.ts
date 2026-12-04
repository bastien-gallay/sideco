/**
 * The Notes tab's discussions (out of main.ts, T448): each thread with its
 * notes and the field to answer it, the new note's field, and the closed
 * discussions kept within reach. What is typed is kept per discussion, so a
 * repaint, Claude answering meanwhile, does not take it.
 */
import type { Command } from "../domain/commands.ts";
import type { Discussion } from "./discussions.ts";
import { h, region } from "./dom.ts";
import { t } from "./locale.ts";
import { wordsField } from "./message-field.ts";
import { send } from "./store.ts";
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

/** What is typed in one discussion's field, and the closing button that says what it will do with it. */
interface Answer {
  field: HTMLTextAreaElement;
  closing: HTMLButtonElement;
  /** Sends the answer typed, if any. */
  reply(event: Event): void;
}

class Panel implements NotesPanel {
  /** Replies being typed, per discussion: they survive a repaint, such as Claude answering meanwhile. */
  private readonly drafts = new Map<string, string>();
  /** The resolved discussions are open to read while the reader keeps them so: a repaint does not fold them back. */
  private resolvedOpen = false;
  private readonly paintThreads: (m: NotesModel) => void;

  constructor(
    private readonly host: HTMLElement,
    private readonly hooks: NotesHooks,
  ) {
    this.paintThreads = region(host, (m: NotesModel) => (m.board ? this.content(m.board, m) : []));
  }

  /** Repaints the discussions without taking the keyboard from a reply being typed. */
  paint(model: NotesModel): void {
    const active = document.activeElement;
    const typing = active instanceof HTMLTextAreaElement && this.host.contains(active) ? active : undefined;
    this.paintThreads(model);
    if (!typing || typing.isConnected) return;
    const again = this.host.querySelector<HTMLTextAreaElement>(`textarea[name="${typing.name}"]`);
    if (!again) return;
    again.value = typing.value;
    again.focus();
    again.setSelectionRange(typing.selectionStart, typing.selectionEnd);
  }

  openResolved(): void {
    this.resolvedOpen = true;
    this.host.querySelector<HTMLDetailsElement>("details.resolved")?.setAttribute("open", "");
  }

  holdsWords(): boolean {
    return [...this.drafts.values()].some((text) => text !== "");
  }

  private content(boardId: string, m: NotesModel): (HTMLElement | false)[] {
    return [
      h("h2", {}, m.threads.length > 0 ? t.openNotes(m.threads.length) : t.notes),
      h("ul", { class: "note-list" }, ...m.threads.map((thread) => this.threadItem(boardId, thread, m))),
      m.live && this.newNote(boardId),
      m.resolved.length > 0 && this.closed(boardId, m),
    ];
  }

  private field(board: string, thread: string, attrs: Record<string, string>, typed?: () => void) {
    const key = `${board}/${thread}`;
    return {
      key,
      field: wordsField(
        attrs,
        this.drafts.get(key) ?? "",
        (words) => {
          this.drafts.set(key, words);
          typed?.();
        },
        this.hooks.handOverAfter,
        this.hooks.say,
      ),
    };
  }

  private newNote(boardId: string): HTMLElement {
    const { key, field } = this.field(boardId, "new", {
      name: "note",
      placeholder: t.notePlaceholder,
      "aria-label": t.newNote,
    });
    const add = (event: Event): void => {
      event.preventDefault();
      const text = field.value.trim();
      if (text) void send({ kind: "note", board: boardId, text });
      field.value = "";
      this.drafts.delete(key);
    };
    return h(
      "form",
      { class: "note-form", onsubmit: add },
      field,
      h("button", { type: "submit", class: "quiet" }, t.addNote),
    );
  }

  private closed(boardId: string, m: NotesModel): HTMLElement {
    return h(
      "details",
      {
        class: "resolved",
        open: this.resolvedOpen,
        ontoggle: (event: Event) => {
          this.resolvedOpen = (event.target as HTMLDetailsElement).open;
        },
      },
      h("summary", {}, t.resolvedNotes(m.resolved.length)),
      h(
        "ul",
        { class: "note-list" },
        ...m.resolved.map((thread) => this.threadItem(boardId, thread, { ...m, live: false }, true)),
      ),
    );
  }

  /** The field that answers a discussion, and its closing button, which says what it will do with the words in it. */
  private answer(boardId: string, thread: Discussion): Answer {
    const closing = h("button", { type: "button", class: "quiet thread-resolve" }) as HTMLButtonElement;
    const offer = (): void => {
      closing.textContent = field.value.trim() ? t.replyAndResolve : t.resolve;
    };
    const { key, field } = this.field(
      boardId,
      thread.id,
      { name: `reply-${thread.id}`, placeholder: t.replyPlaceholder, "aria-label": t.replyTo(thread.id) },
      () => offer(),
    );
    offer();
    /** The answer being typed, taken out of the field: said once, by whoever asks for it. */
    const typed = (): Command[] => {
      const text = field.value.trim();
      field.value = "";
      this.drafts.delete(key);
      return text ? [{ kind: "reply", board: boardId, to: thread.id, text }] : [];
    };
    // Answering a note shows its card, as its title does: the keyboard stays in the answer.
    const on = thread.on;
    field.addEventListener("focus", () => {
      if (on?.label !== undefined && this.hooks.selected() !== on.id) this.hooks.selectFromNotes(on.id);
    });
    // Closing with an answer still in the field says it first: nothing typed is lost.
    closing.onclick = () => void send(...typed(), { kind: "resolve", board: boardId, id: thread.id });
    const reply = (event: Event): void => {
      event.preventDefault();
      const saying = typed();
      if (saying.length > 0) void send(...saying);
    };
    return { field, closing, reply };
  }

  private threadItem(boardId: string, thread: Discussion, m: NotesModel, resolved = false): HTMLElement {
    const on = thread.on;
    const { field, closing, reply } = this.answer(boardId, thread);
    return h(
      "li",
      {
        class: on && on.id === m.selected ? "thread is-current" : "thread",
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
      !resolved &&
        h(
          "div",
          { class: "thread-foot" },
          h("span", { class: `thread-waits waits-${thread.waits}` }, t.waits[thread.waits]),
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
