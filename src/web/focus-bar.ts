/**
 * The focus of a board in the page: the bar that says what is pointed at and
 * why, over the board, and the gestures of the reader on it. Claude points by
 * `sideco focus`; the reader points too (S334), by F on the card chosen or the
 * button of its Detail tab, and copies the link of what is pointed at. The
 * reader puts the focus aside without lifting it (S335): this page then shows
 * the board whole, Claude keeps its focus, and a word in the bar recalls it.
 */
import type { Locale } from "../domain/i18n.ts";
import { isBoardId, isElementId } from "../domain/ids.ts";
import { boardLink, cardLink } from "../domain/links.ts";
import type { Board } from "../domain/workspace.ts";
import { chosenCards } from "./chosen-more.ts";
import { h, region } from "./dom.ts";
import { askToTell, canAsk } from "./focus-notify.ts";
import { locale, t } from "./locale.ts";
import { changed, currentBoard, isLive, send, state } from "./store.ts";

const WORDS: Record<
  Locale,
  {
    copy: string;
    copied: string;
    refused: string;
    aside: string;
    asideTitle: string;
    put: (cards: number) => string;
    show: string;
    into: string;
    out: string;
    isIn: (ids: readonly string[]) => string;
    isOut: (ids: readonly string[]) => string;
    ask: string;
    askTitle: string;
  }
> = {
  en: {
    copy: "Copy the link",
    copied: "Link copied",
    refused: "The browser did not let the link be copied",
    aside: "Put aside",
    asideTitle: "On this page alone: the focus stays, for Claude and for the others",
    put: (cards) => `Focus put aside: ${cards} card${cards > 1 ? "s" : ""}`,
    show: "Show it",
    into: "Put in the focus",
    out: "Take out of the focus",
    isIn: (ids) => `${ids.join(", ")} ${ids.length > 1 ? "are" : "is"} in the focus`,
    isOut: (ids) => `${ids.join(", ")} ${ids.length > 1 ? "are" : "is"} out of the focus`,
    ask: "Notify me when Claude needs me",
    askTitle: "A system notification while this page is hidden, when Claude points or hands over",
  },
  fr: {
    copy: "Copier le lien",
    copied: "Lien copié",
    refused: "Le navigateur n'a pas laissé copier le lien",
    aside: "Mettre de côté",
    asideTitle: "Sur cette page seulement : le focus reste, pour Claude et pour les autres",
    put: (cards) => `Focus mis de côté : ${cards} carte${cards > 1 ? "s" : ""}`,
    show: "Le montrer",
    into: "Mettre au focus",
    out: "Sortir du focus",
    isIn: (ids) => `${ids.join(", ")} ${ids.length > 1 ? "sont" : "est"} au focus`,
    isOut: (ids) => `${ids.join(", ")} ${ids.length > 1 ? "sont sortis" : "est sorti"} du focus`,
    ask: "Me notifier quand Claude a besoin de moi",
    askTitle: "Une notification système quand la page est cachée et que Claude pointe ou passe la main",
  },
};
const w = WORDS[locale];

export const focusBar = h("div", { class: "focus-bar", hidden: true });

/** The focus this reader put aside, as it was then: one set anew is shown again. */
let aside: string | undefined;
const signed = (board: Board): string => `${board.id} ${JSON.stringify(board.focus)}`;
const isAside = (board: Board): boolean => board.focus !== null && aside === signed(board);

/** The board as this reader sees it: without its focus while it is put aside. */
export function focusShown(board: Board | undefined): Board | undefined {
  return board && isAside(board) ? { ...board, focus: null } : board;
}

/** The link of what is pointed at: the card when it is one, else the board, which shows its focus. */
async function copyLink(board: Board, ids: readonly string[], say: (words: string) => void): Promise<void> {
  const [only, more] = ids;
  if (!isBoardId(board.id)) return;
  const one = only !== undefined && more === undefined && isElementId(only) ? only : undefined;
  const link = one ? cardLink(board.id, one) : boardLink(board.id);
  try {
    await navigator.clipboard.writeText(`${location.origin}${location.pathname}${link}`);
    say(w.copied);
  } catch {
    say(w.refused);
  }
}

interface BarModel {
  board: string;
  ids: string[];
  reason?: string;
  live: boolean;
  aside: boolean;
  /** The reader was never asked for notifications (T379). */
  ask: boolean;
}

let speak: (words: string) => void = () => {};

/** A button of the bar was pressed and the bar is to be drawn again: the keyboard follows. */
let moved = false;

const paintFocus = region(focusBar, (m: BarModel) => {
  if (moved) queueMicrotask(() => focusBar.querySelector("button")?.focus());
  moved = false;
  const board = currentBoard();
  const button = (words: string, onclick: () => void, title?: string): HTMLElement =>
    h("button", { type: "button", class: "quiet", title, onclick }, words);
  const setAside = (now: boolean): void => {
    aside = now && board ? signed(board) : undefined;
    // The button pressed goes with the repaint: the keyboard is given to the one that takes its place.
    moved = true;
    changed();
    speak(now ? w.put(m.ids.length) : t.focus(m.ids.join(", ")));
  };
  if (m.aside) return [h("span", {}, w.put(m.ids.length)), button(w.show, () => setAside(false))];
  return [
    h("span", {}, h("strong", {}, t.focus(m.ids.join(", "))), m.reason ? ` — ${m.reason}` : ""),
    h(
      "span",
      { class: "focus-acts" },
      board && button(w.copy, () => void copyLink(board, m.ids, speak)),
      button(w.aside, () => setAside(true), w.asideTitle),
      m.live && button(t.clearFocus, () => void send({ kind: "focus", board: m.board, ids: [] })),
      // Asked once, on the reader's gesture: the next focus finds them even with the page hidden (T379).
      m.ask && button(w.ask, () => void askToTell().finally(() => changed()), w.askTitle),
    ),
  ];
});

/** Shows the bar while the board has a focus, and what it says; `say` tells a screen reader what a button did. */
export function paintFocusBar(board: Board | undefined, live: boolean, say: (words: string) => void): void {
  speak = say;
  focusBar.hidden = !board?.focus;
  // A focus lifted takes what was put aside with it: the same one, set again, is shown.
  if (board && !board.focus && aside?.startsWith(`${board.id} `)) aside = undefined;
  if (!board?.focus) return;
  const { ids, reason } = board.focus;
  paintFocus({ board: board.id, ids, reason, live, aside: isAside(board), ask: canAsk() });
}

/**
 * Puts the cards in the focus, beside what is pointed at already and for the same reason; takes them out when
 * they all are in it (T340: every card chosen at once).
 */
export function toggleFocus(board: Board, cards: readonly string[]): void {
  const ids = board.focus?.ids ?? [];
  const out = cards.every((id) => ids.includes(id));
  const next = out
    ? ids.filter((id) => !cards.includes(id))
    : [...ids, ...cards.filter((id) => !ids.includes(id))];
  // Pointing shows the focus again: what was put aside is no longer the one there.
  aside = undefined;
  speak(out ? w.isOut(cards) : w.isIn(cards));
  void send({
    kind: "focus",
    board: board.id,
    ids: next,
    reason: next.length > 0 ? board.focus?.reason : undefined,
  });
}

/**
 * F: every card chosen when several are (T340), else the card under the keyboard,
 * as the other keys of a card take it, else the card chosen, is pointed at, or no
 * longer. False with none, or on a board that cannot be written: the key is then the browser's.
 */
export function pointAtChosen(): boolean {
  const board = currentBoard();
  const under = document.activeElement?.closest<SVGGElement>("g.card")?.dataset.id;
  const one = under ?? state.selected;
  const several = chosenCards(board);
  const ids = several.length > 0 ? several : one ? [one] : [];
  if (!board || ids.length === 0 || !isLive()) return false;
  toggleFocus(board, ids);
  return true;
}

let held = false;

/** The button of the Detail tab that does what F does, for who has no keyboard at hand. */
export function focusButton(id: string, inFocus: boolean): HTMLElement {
  const words = t.withKey(inFocus ? w.out : w.into, "F");
  const press = (): void => {
    const board = currentBoard();
    if (!board) return;
    held = true;
    toggleFocus(board, [id]);
  };
  const button = h("button", { type: "button", class: "quiet focus-toggle", onclick: press }, words);
  // Pressed, the button is drawn again with its other word: the keyboard stays on it.
  if (held) queueMicrotask(() => button.isConnected && button.focus());
  held = false;
  return button;
}
