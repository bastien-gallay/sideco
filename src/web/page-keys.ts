/**
 * The keys of the whole page (out of main.ts, T171): wherever the keyboard is,
 * except in a text being typed. main.ts says what each one does; this module
 * says which key asks for it.
 */

import type { Locale } from "../domain/i18n.ts";
import type { PAGE_GESTURES } from "../domain/usage-names.ts";
import { removeShownBoard } from "./board-menu.ts";
import { openBoardPalette, paletteFits } from "./board-palette.ts";
import { openNewBoard } from "./boards.ts";
import { cardOf } from "./card-key.ts";
import { lead, tell } from "./chords.ts";
import { cardNode } from "./lane-scroll.ts";
import { locale } from "./locale.ts";
import { OWN_CHORD } from "./own-chord.ts";
import { toPicker } from "./picker-keys.ts";
import { isWide, ROOM, toggleWidth } from "./right-width.ts";
import { currentBoard, isLive, posts, settled, state } from "./store.ts";
import { LETTERED, letterOfTab, type Tab, tabOfLetter } from "./tab-keys.ts";
import { tabName } from "./tabs.ts";
import { counted } from "./usage.ts";
import { FOLD_WORDS, foldable, toggleView } from "./view-fold.ts";

export interface PageKeys {
  /** `/` or Ctrl+K: the search. False where there is no board to search: the key is then the browser's. */
  find(): boolean;
  /** `?`: the sheet of the keys and gestures. */
  keys(): void;
  /** `F`: the card chosen is pointed at, or no longer (S334). False with no card chosen: the key is the browser's. */
  focus(): boolean;
  /** `<` and `>`, or `[` and `]`: a side panel folds, or comes back. */
  fold(side: "left" | "right"): void;
  /** B then Z: the board alone, or the whole page again. */
  zen(): void;
  /** P then a letter: a tab of the right panel, the panel with it; nothing for a tab with nothing to show. */
  tab(tab: Tab): void;
  undo(): void;
  redo(): void;
  /** Ctrl+Enter: the turn goes to Claude, with the word in the field. False while it cannot be sent. */
  send(): boolean;
}

/** Fails to compile while a key of the page has no name in the usage journal's inventory (T576). */
export const KEYS_NAMED: `page.${keyof PageKeys}` extends (typeof PAGE_GESTURES)[number] ? true : never =
  true;

/**
 * ⌘↵ in a field hands the turn over from there too (T615): the field first does with the Enter what it
 * does (a title saved, a label added, its form sent), then, once all that is kept, the turn goes; refused,
 * it stays. Listened in the capture, as most fields stop their Enter. A field whose own keys use the chord
 * (the detail, the fields that hand over themselves) is marked OWN_CHORD; a dialog keeps it too.
 */
function mountSendFromFields(on: PageKeys): void {
  window.addEventListener(
    "keydown",
    (event) => {
      const chord =
        event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
      const field = event.target;
      if (!chord || event.isComposing || !editable(field) || dialogOpen() || field.closest(`[${OWN_CHORD}]`))
        return;
      // Held down, it hands over once.
      if (event.repeat) return void event.preventDefault();
      // A field of a form is sent by its form, which the chord does not submit everywhere: the page does it.
      const form = field instanceof HTMLInputElement ? field.form : null;
      if (form) event.preventDefault();
      const refused = posts.refused;
      // After the field's own keys, which run once this capture is over.
      setTimeout(async () => {
        form?.requestSubmit();
        await quiet();
        if (posts.refused === refused) on.send();
      });
    },
    true,
  );
}

/** Resolves once no save is under way and none began since: a field may save in several batches, one after another. */
async function quiet(): Promise<void> {
  for (let seen = -1; seen !== posts.begun; ) {
    seen = posts.begun;
    await settled();
    // The next batch begins once the last is answered: a turn of the loop lets it.
    await new Promise((resolve) => setTimeout(resolve));
  }
}

const dialogOpen = (): boolean => document.querySelector("dialog[open]") !== null;

/** A field the keyboard writes in. */
function editable(target: EventTarget | null): target is HTMLElement {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  );
}

/** A text being typed has its own keys, and a question asked in a dialog comes first. */
const typing = (target: EventTarget | null): boolean => dialogOpen() || editable(target);

/** What a key alone asks for, by what it writes; undefined for a key the page does not take. */
function plain(key: string, on: PageKeys): (() => unknown) | undefined {
  if (key === "/") return on.find;
  if (key === "?") return on.keys;
  if (key === "f" || key === "F") return on.focus;
  // The list of sessions needs nothing of main.ts: it is found where it stands.
  if (key === "s" || key === "S") return () => toPicker("session");
  // < and > a key away on a French keyboard, [ and ] on an American one (T201).
  if (key === "<" || key === "[") return () => on.fold("left");
  if (key === ">" || key === "]") return () => on.fold("right");
  return undefined;
}

/** What a key asks for with Ctrl or ⌘ held. */
function chord(key: string, shift: boolean, on: PageKeys): (() => unknown) | undefined {
  if (key === "z") return shift ? on.redo : on.undo;
  if (shift) return undefined;
  if (key === "k") return on.find;
  if (key === "y") return on.redo;
  // Sending is one chord from anywhere: from a text being typed, mountSendFromFields hears it (T615).
  if (key === "enter") return on.send;
  return undefined;
}

/**
 * Listens to the keys of the page. A key whose action answers false was not taken: the browser keeps it.
 * Each is counted for the usage journal (T576), under a name of its inventory.
 */
export function mountPageKeys(keys: PageKeys): void {
  const on = counted(keys);
  mountLeads(on);
  mountSendFromFields(on);
  window.addEventListener("keydown", (event) => {
    if (event.altKey || typing(event.target)) return;
    const held = event.ctrlKey || event.metaKey;
    const act = held ? chord(event.key.toLowerCase(), event.shiftKey, on) : plain(event.key, on);
    // A key held down points once: each repeat would put the card in and out again.
    // Nor does it open the sheet of keys again, which the same key closes.
    if (event.repeat && (act === on.focus || act === on.keys)) return void event.preventDefault();
    if (act && act() !== false) event.preventDefault();
  });
}

const WORDS: Record<
  Locale,
  { zen: string; remove: string; boards: string; fresh: string; noCard: string; wide: string; narrow: string }
> = {
  en: {
    zen: "zen: the board alone",
    remove: "remove the board",
    boards: "the list of boards",
    fresh: "a new board",
    noCard: "Choose a card first: Detail reads the card chosen",
    wide: "wide",
    narrow: "its own width",
  },
  fr: {
    zen: "zen : le tableau seul",
    remove: "supprimer le tableau",
    boards: "la liste des tableaux",
    fresh: "un nouveau tableau",
    noCard: "Choisis d'abord une carte : Détail lit la carte choisie",
    wide: "large",
    narrow: "sa largeur",
  },
};

/** The card that holds the keyboard, as an element: P then D reads it, as I does. */
const heldCard = (): SVGGElement | null | undefined =>
  cardOf(document.activeElement) === undefined ? undefined : document.activeElement?.closest("g.card");

/** Whether the Detail tab waits for a card chosen. */
const tabOff = (): boolean => document.querySelector("#tab-detail")?.getAttribute("aria-disabled") === "true";

/** Whether P then D can do nothing here: Detail waits for a card, and none holds the keyboard, or a link is drawn. */
const detailOff = (): boolean => tabOff() && (!heldCard() || state.linking !== null);

/**
 * P then D (T353): Detail, of the card chosen; with none, of the card under the keyboard, by the path of I, which chooses it as a click would; the keyboard then
 * stays on the card, where I would have taken it into the panel. Elsewhere the tab, or why it cannot open.
 */
function toDetail(on: PageKeys): void {
  const held = heldCard();
  if (!tabOff()) on.tab("detail");
  else if (detailOff() || !held) tell(w.noCard);
  else {
    held.dispatchEvent(new KeyboardEvent("keydown", { key: "i", bubbles: true, cancelable: true }));
    cardNode(held.dataset.id ?? "")?.focus({ preventScroll: true });
  }
}
const w = WORDS[locale];

/** P then L: the right panel wide, or back to its width; folded, it opens wide. */
function widen(on: PageKeys): void {
  const folded = document.querySelector(".work.fold-right") !== null;
  if (folded) on.fold("right");
  if (!folded || !isWide()) toggleWidth();
}

/** The leading letters of the page (T353): B for the board, and N for a new one (T423), P for the right panel; anywhere but in a text. */
function mountLeads(on: PageKeys): void {
  const anywhere = (target: EventTarget | null): boolean => !typing(target);
  const BOARD: Record<string, () => unknown> = {
    z: on.zen,
    d: removeShownBoard,
    b: () => (paletteFits() ? openBoardPalette() : toPicker("board")),
    n: () => openNewBoard(),
    f: toggleView,
  };
  lead("b", {
    leads: anywhere,
    follow: (event) => BOARD[event.key.toLowerCase()],
    hints: () => [
      ["Z", w.zen],
      ["D", w.remove],
      ["B", w.boards],
      ["N", w.fresh],
      ["F", FOLD_WORDS.key, !foldable(currentBoard()) || !isLive()],
    ],
  });
  lead("p", {
    leads: anywhere,
    follow: (event) => {
      // L, past 1100 px: the panel wide or back; folded, it opens wide (T514).
      if (event.key.toLowerCase() === "l" && ROOM.matches) return () => widen(on);
      const tab = tabOfLetter(event.key);
      if (tab === "detail") return () => toDetail(on);
      return tab ? () => on.tab(tab) : undefined;
    },
    hints: () => [
      ...LETTERED.map((tab) => [letterOfTab(tab), tabName(tab), tab === "detail" && detailOff()] as const),
      ...(ROOM.matches ? [["L", isWide() ? w.narrow : w.wide] as const] : []),
    ],
  });
}
