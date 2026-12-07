/**
 * A card read in a sheet (T543, after the T517 spike): its detail at a reading width, and its discussions one open
 * at a time, as in the Notes tab (T516). Anchored right over the canvas, so the card stays in sight beside it; its
 * labels and links stay in the right panel. V on a card opens it, and the sheet follows the card chosen; V again,
 * Escape or its × closes it, the keyboard back on the card. Its words live here, as messages.ts is at its ceiling.
 */
import type { Locale } from "../domain/i18n.ts";
import type { Board } from "../domain/workspace.ts";
import { onCardKey } from "./card-key.ts";
import { cardBoard } from "./cited.ts";
import { type Discussion, discussions, resolvedDiscussions } from "./discussions.ts";
import { h, region } from "./dom.ts";
import { Drafts } from "./drafts.ts";
import { cardNode } from "./lane-scroll.ts";
import { locale, t } from "./locale.ts";
import { markdownNodes } from "./markdown.ts";
import { mountNotes, type NotesHooks, type NotesPanel } from "./notes-panel.ts";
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
}

export interface CardSheet {
  /** Shows the card chosen, while the sheet is open; closes it once no card is chosen. */
  paint(board: Board | undefined, live: boolean, unread: string[]): void;
  open(id: string): void;
  /** The button of the right panel that opens the sheet on its card. */
  readButton(id: string): HTMLElement;
}

interface Head {
  id: string;
  label: string;
  detail: string | undefined;
}

class Sheet implements CardSheet {
  private readonly words = WORDS[locale];
  /** The card read, while the sheet is open. */
  private shown: string | undefined;
  private readonly top = h("div", { class: "card-sheet-card" });
  private readonly sheet: HTMLElement;
  private readonly notes: NotesPanel;
  private readonly paintTop: (m: Head) => void;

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
    this.shown = id;
    this.sheet.setAttribute("aria-label", this.words.sheetOf(id));
    this.paintTop({ id, label: card.label, detail: card.detail });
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

  private close(toCard: boolean): void {
    const was = this.shown;
    const held = this.sheet.contains(document.activeElement);
    this.shown = undefined;
    this.sheet.hidden = true;
    this.canvas.classList.remove("has-sheet");
    // Emptied, so no field of it answers for the Notes tab's (R, the writing told to Claude).
    this.notes.paint({
      board: undefined,
      live: false,
      selected: null,
      threads: [],
      resolved: [],
      unread: [],
    });
    // Closed by a change while it held the keyboard: the keyboard goes to the board, not to nothing.
    if (held && !toCard) document.querySelector<SVGGElement>('.sideco-board g.card[tabindex="0"]')?.focus();
    if (toCard && was) this.hooks.toCard(was);
  }

  private onKey(event: KeyboardEvent): void {
    const typing = event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement;
    const v = event.key.toLowerCase() === "v" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey;
    if ((event.key !== "Escape" && !v) || event.defaultPrevented || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    this.close(true);
  }

  private head(m: Head): HTMLElement[] {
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
      m.detail
        ? h("div", { class: "card-sheet-detail" }, ...markdownNodes(m.detail, cardBoard))
        : h("p", { class: "hint card-sheet-detail" }, t.noDetail),
    ];
  }
}

export const mountCardSheet = (canvas: HTMLElement, hooks: CardSheetHooks): CardSheet =>
  new Sheet(canvas, hooks);
