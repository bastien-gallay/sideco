/**
 * A card's detail being written (T405): one field, made once, so the words keep their place and the keyboard
 * through every repaint. E on the card, in its panel or in its sheet opens it, in the sheet while the sheet reads
 * the card (T553), else in the panel; Escape leaves the detail as it was, ⌘↵ or Ctrl+Enter
 * keeps the words. A # offers the cards (T344); an image pasted is kept beside the journal (T345).
 */
import type { Board } from "../domain/workspace.ts";
import { completeCards } from "./card-complete.ts";
import { askDetail } from "./chosen-more.ts";
import { h } from "./dom.ts";
import { t } from "./locale.ts";
import { OWN_CHORD } from "./own-chord.ts";
import { pasteImages } from "./paste-image.ts";
import { send } from "./store.ts";
import { keptLines } from "./view.ts";

/** Where the keyboard was when the detail was asked for: it goes back there. */
export type DetailFrom = "card" | "panel" | "sheet";

/** What writing a detail asks of the page around it. */
export interface DetailEditHooks {
  board(): Board | undefined;
  live(): boolean;
  /** Puts the field of the card in sight. */
  reveal(id: string): void;
  repaint(): void;
  /** Gives the keyboard back where it was taken from. */
  back(id: string, from: DetailFrom): void;
  say(words: string): void;
  speak(words: string): void;
  /** The keys that keep the words, as this computer writes them. */
  keys: string;
}

/** The nearest box above `el` that scrolls: the panel, or the card's sheet, where the detail is written. */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let at = el.parentElement; at; at = at.parentElement)
    if (/(auto|scroll)/.test(getComputedStyle(at).overflowY)) return at;
  return null;
}

export class DetailEdit {
  /** The box that scrolls where the field is painted, found on opening (T628). */
  private scroller: HTMLElement | null = null;
  readonly field: HTMLTextAreaElement;
  /** The card whose detail is being written, and where the keyboard was when it was asked for. */
  private edit: { id: string; from: DetailFrom } | undefined;
  private sending = false;

  constructor(private readonly hooks: DetailEditHooks) {
    this.field = pasteImages(
      completeCards(
        h("textarea", {
          name: "detail",
          class: "card-panel-editor",
          // ⌘↵ saves the detail, where Enter breaks the line: the chord is its own (T615).
          [OWN_CHORD]: "",
          rows: 3,
          "aria-describedby": "detail-keys",
        }),
      ),
      hooks.say,
    );
    this.field.addEventListener("input", () => this.fit());
    // Narrowed or widened, its lines wrap anew: the field fits them again (T628). Its own height, which fit sets, is no reason.
    let width = 0;
    new ResizeObserver(() => {
      if (this.field.clientWidth === width) return;
      width = this.field.clientWidth;
      this.fit();
    }).observe(this.field);
    this.field.addEventListener("keydown", (event) => this.onKey(event));
  }

  /** The card whose detail is being written, if any. */
  get id(): string | undefined {
    return this.edit?.id;
  }

  get saving(): boolean {
    return this.sending;
  }

  /** Opens the card's detail for writing: the words from their first line, the keyboard in them. */
  open(id: string, from: DetailFrom): void {
    const element = this.hooks.board()?.elements.find((e) => e.id === id);
    if (!element || !this.hooks.live()) return;
    if (this.edit?.id !== id) this.field.value = element.detail ?? "";
    this.edit = { id: askDetail(id), from };
    this.field.setAttribute("aria-label", t.detailOf(id));
    this.hooks.reveal(id);
    this.hooks.repaint();
    // Painted in the panel or the card's sheet: what scrolls there, looked up once, not at each key.
    this.scroller = scrollerOf(this.field);
    this.fit();
    this.field.focus();
    this.field.setSelectionRange(0, 0);
    // The field does not scroll, its panel does: the panel shows its first line.
    if (this.scroller) {
      const above = this.scroller.getBoundingClientRect().top - this.field.getBoundingClientRect().top;
      if (above > 0) this.scroller.scrollTop -= above;
    }
  }

  /** The field, what its keys do, and its buttons: painted where the detail is written. */
  parts(): HTMLElement[] {
    return [
      this.field,
      h("p", { class: "hint card-panel-keys", id: "detail-keys" }, t.detailKeys(this.hooks.keys)),
      h(
        "div",
        { class: "card-panel-actions" },
        h(
          "button",
          { type: "button", class: "primary", disabled: this.sending, onclick: () => void this.save() },
          t.saveDetail,
        ),
        h("button", { type: "button", disabled: this.sending, onclick: () => this.close() }, t.cancel),
      ),
    ];
  }

  /** Leaves the detail as it was, and gives the keyboard back where it was taken from. */
  close(): void {
    const edit = this.edit;
    this.edit = undefined;
    this.hooks.repaint();
    if (edit) this.hooks.back(edit.id, edit.from);
  }

  /** Keeps the words written: nothing is sent when they say what the card already says. */
  async save(): Promise<void> {
    const edit = this.edit;
    const board = this.hooks.board();
    const element = board?.elements.find((e) => e.id === edit?.id);
    if (!edit || !board || !element || this.sending) return;
    const detail = keptLines(this.field.value);
    if (detail === (element.detail ?? "")) {
      this.close();
      return;
    }
    this.sending = true;
    this.hooks.repaint();
    const done = await send({ kind: "annotate", board: board.id, id: edit.id, detail });
    this.sending = false;
    if (done === undefined) {
      // Refused or not sent: the words stay, to be saved again or cancelled.
      this.hooks.repaint();
      this.field.focus();
      return;
    }
    this.close();
    this.hooks.speak(t.detailSaved(edit.id));
  }

  /** A card given a new id keeps the words being written on it, and the keyboard (T224). */
  renamed(from: string, to: string): void {
    if (this.edit?.id === from) this.edit = { ...this.edit, id: to };
  }

  /** The card gone from the board: the edit ends, and the words not kept are said, to be copied. */
  letGoIfGone(board: Board | undefined): void {
    if (!this.edit || board?.elements.some((e) => e.id === this.edit?.id)) return;
    const words = this.field.value.trim();
    if (words) this.hooks.say(t.wordsOrphaned(this.edit.id, words));
    this.edit = undefined;
  }

  /** The field as tall as its words, measured once folded: the panel that scrolls keeps its place meanwhile (T628). */
  private fit(): void {
    const kept = this.scroller?.scrollTop ?? 0;
    this.field.style.height = "auto";
    this.field.style.height = `${this.field.scrollHeight + 2}px`;
    if (this.scroller) this.scroller.scrollTop = kept;
  }

  private onKey(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.close();
    } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void this.save();
    }
  }
}
