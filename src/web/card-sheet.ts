/**
 * A card read in a sheet (T543, after the T517 spike): its detail at a reading width, and its discussions one open
 * at a time, as in the Notes tab (T516). Anchored right over the canvas, so the card stays in sight beside it; its
 * labels and links stay in the right panel. V on a card opens it, and the sheet follows the card chosen; V again,
 * Escape or its × closes it, the keyboard back on the card. E there writes the detail in it, as in the panel
 * (T553); closed while written, the words go on in the panel. Its words live here, as messages.ts is at its ceiling.
 */
import type { Locale } from "../domain/i18n.ts";
import type { Board } from "../domain/workspace.ts";
import { onCardKey } from "./card-key.ts";
import { cardBoard } from "./cited.ts";
import type { DetailEdit } from "./detail-edit.ts";
import { type Discussion, discussions, resolvedDiscussions } from "./discussions.ts";
import { h, region } from "./dom.ts";
import { Drafts } from "./drafts.ts";
import { cardNode } from "./lane-scroll.ts";
import { locale, t } from "./locale.ts";
import { markdownNodes } from "./markdown.ts";
import { mountNotes, type NotesHooks, type NotesPanel } from "./notes-panel.ts";
import { editFromPanel } from "./panel-keys.ts";
import { state } from "./store.ts";

const WORDS: Record<Locale, { open: string; close: string; sheetOf: (id: string) => string }> = {
  en: { open: "Read in a sheet", close: "Close the sheet", sheetOf: (id) => `Card ${id}, to read` },
  fr: { open: "Lire en feuille", close: "Fermer la feuille", sheetOf: (id) => `Carte ${id}, à lire` },
};

/** What the sheet asks of the page around it. */
export interface CardSheetHooks {
  notes: NotesHooks;
  /** Chooses the card on the board. */
  select(id: string): void;
  /** Gives the card the keyboard. */
  toCard(id: string): void;
  /** Paints the page again: the sheet with it. */
  repaint(): void;
  /** The detail being written: here while the sheet reads its card. */
  detail: DetailEdit;
}

export interface CardSheet {
  /** Shows the card chosen, while the sheet is open; closes it once no card is chosen. */
  paint(board: Board | undefined, live: boolean, unread: string[]): void;
  open(id: string): void;
  /** The button of the right panel that opens the sheet on its card. */
  readButton(id: string): HTMLElement;
  /** Whether the sheet is open on that card: its detail is written there. */
  reads(id: string): boolean;
  /** Gives the keyboard to the button that writes the detail. */
  toEdit(): void;
}

interface Head {
  id: string;
  label: string;
  /** None while it is being written: the field holds the words then. */
  detail: string | undefined;
  live: boolean;
  editing: boolean;
  saving: boolean;
}

class Sheet implements CardSheet {
  private readonly words = WORDS[locale];
  /** The card read, while the sheet is open. */
  private shown: string | undefined;
  private readonly top = h("div", { class: "card-sheet-card" });
  private readonly sheet: HTMLElement;
  private readonly notes: NotesPanel;
  private paintTop: (m: Head) => void;

  constructor(
    private readonly canvas: HTMLElement,
    private readonly hooks: CardSheetHooks,
  ) {
    const notesHost = h("div", { class: "card-sheet-notes" });
    this.sheet = h("section", { class: "card-sheet", tabindex: -1, hidden: true }, this.top, notesHost);
    canvas.append(this.sheet);
    // Its own drafts: an answer begun here is not one the Notes tab shows stale beside it.
    this.notes = mountNotes(
      notesHost,
      hooks.notes,
      new Drafts(globalThis.sessionStorage, "sideco-sheet-draft:"),
    );
    this.paintTop = region(this.top, (m: Head) => this.head(m));
    // V on a card opens its sheet, or closes it; V in the sheet, out of a field, Escape too.
    onCardKey("v", (_, card) => {
      if (this.shown === card) this.close(true);
      else this.open(card);
      return true;
    });
    this.sheet.addEventListener("keydown", (event) => this.onKey(event));
    // E writes the detail here, as in the panel (T553); already written here, it does nothing more.
    editFromPanel(this.sheet, () => {
      if (this.shown && !this.writes(this.shown)) this.hooks.detail.open(this.shown, "sheet");
    });
  }

  open(id: string): void {
    this.shown = id;
    this.sheet.hidden = false;
    this.canvas.classList.add("has-sheet");
    // Choosing the card paints the page; chosen already, the sheet is painted here.
    if (state.selected !== id) this.hooks.select(id);
    else this.hooks.repaint();
    this.sheet.focus();
    // In sight beside the sheet: the canvas keeps the sheet's width free on its right (styles.css).
    requestAnimationFrame(() => cardNode(id)?.scrollIntoView({ block: "nearest", inline: "nearest" }));
  }

  paint(board: Board | undefined, live: boolean, unread: string[]): void {
    if (this.shown === undefined) return;
    // The sheet follows the card chosen; none chosen, or the card gone, it closes.
    const id = state.selected ?? undefined;
    const card = id ? board?.elements.find((e) => e.id === id) : undefined;
    if (!board || !id || !card) {
      this.close(false);
      return;
    }
    // Following another card while the detail of its own was written here: the words go on in the panel.
    if (this.shown !== id && this.writes(this.shown)) this.handOver(this.shown, false);
    this.shown = id;
    this.sheet.setAttribute("aria-label", this.words.sheetOf(id));
    const editing = live && this.writes(id);
    this.paintTop({
      id,
      label: card.label,
      detail: editing ? undefined : card.detail,
      live,
      editing,
      saving: this.hooks.detail.saving,
    });
    const ofCard = (thread: Discussion) => thread.on?.id === id;
    this.notes.paint({
      board: board.id,
      live,
      selected: id,
      threads: discussions(board).filter(ofCard),
      resolved: resolvedDiscussions(board).filter(ofCard),
      unread,
      on: id,
    });
  }

  readButton(id: string): HTMLElement {
    return h(
      "button",
      { type: "button", class: "quiet card-sheet-open", onclick: () => this.open(id) },
      this.words.open,
    );
  }

  reads(id: string | undefined): boolean {
    return id !== undefined && this.shown === id;
  }

  toEdit(): void {
    this.top.querySelector<HTMLButtonElement>(".card-sheet-edit")?.focus();
  }

  private close(toCard: boolean): void {
    const was = this.shown;
    const writing = this.writes(was);
    const held = this.sheet.contains(document.activeElement);
    this.shown = undefined;
    this.sheet.hidden = true;
    this.canvas.classList.remove("has-sheet");
    // Emptied, and painted afresh when it opens again: the field is never left behind in it, nor its keys.
    this.top.replaceChildren();
    this.paintTop = region(this.top, (m: Head) => this.head(m));
    // Emptied, so no field of it answers for the Notes tab's (R, the writing told to Claude).
    this.notes.paint({
      board: undefined,
      live: false,
      selected: null,
      threads: [],
      resolved: [],
      unread: [],
    });
    // Closed while the detail was written here: the words go on in the panel, the keyboard in them.
    if (was && writing) this.handOver(was, toCard);
    // Closed by a change while it held the keyboard: the keyboard goes to the board, not to nothing.
    else if (held && !toCard)
      document.querySelector<SVGGElement>('.sideco-board g.card[tabindex="0"]')?.focus();
    else if (toCard && was) this.hooks.toCard(was);
  }

  /** Whether the detail of that card is being written. */
  private writes(id: string | undefined): boolean {
    return id !== undefined && this.hooks.detail.id === id;
  }

  /** The detail written here goes on in the panel; from a paint, once it is over, not inside it. */
  private handOver(id: string, now: boolean): void {
    if (now) this.hooks.detail.open(id, "panel");
    else queueMicrotask(() => this.hooks.detail.open(id, "panel"));
  }

  private onKey(event: KeyboardEvent): void {
    const typing = event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement;
    const v = event.key.toLowerCase() === "v" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey;
    if ((event.key !== "Escape" && !v) || event.defaultPrevented || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    this.close(true);
  }

  private head(m: Head): (HTMLElement | false)[] {
    const close = this.words.close;
    return [
      h(
        "div",
        { class: "card-sheet-head" },
        h("h2", { class: "card-sheet-title" }, `${m.id} · ${m.label}`),
        h(
          "button",
          {
            type: "button",
            class: "quiet card-sheet-close",
            "aria-label": close,
            title: close,
            // Keyed: the keyboard stays on it when Claude changes the card under the sheet.
            "data-focus": "card-sheet-close",
            onclick: () => this.close(true),
          },
          "×",
        ),
      ),
      ...(m.editing ? this.hooks.detail.parts() : this.reading(m)),
    ];
  }

  /** The detail read, and, on a live board, the button that writes it. */
  private reading(m: Head): (HTMLElement | false)[] {
    return [
      m.detail
        ? h("div", { class: "card-sheet-detail" }, ...markdownNodes(m.detail, cardBoard))
        : h("p", { class: "hint card-sheet-detail" }, t.noDetail),
      m.live &&
        h(
          "button",
          {
            type: "button",
            class: "quiet card-sheet-edit",
            "data-focus": "card-sheet-edit",
            onclick: () => this.hooks.detail.open(m.id, "sheet"),
          },
          m.detail ? t.editDetail : t.addDetail,
        ),
    ];
  }
}

export const mountCardSheet = (canvas: HTMLElement, hooks: CardSheetHooks): CardSheet =>
  new Sheet(canvas, hooks);
