/**
 * `#` typed in a detail or a note offers the project's cards (T344), the board
 * shown first: their id and title, filtered as the words go on. ↑ ↓ choose,
 * Enter or Tab writes `#ID`, which the page makes a link (T343), and Escape
 * puts the list away, the words left as they are. A textarea has no datalist,
 * so the list is the find bar's, under the field.
 */
import type { Locale } from "../domain/i18n.ts";
import { answering, type Citable, citableOf, citing } from "./citing.ts";
import { h } from "./dom.ts";
import { locale } from "./locale.ts";
import { currentBoard, shown } from "./store.ts";

const WORDS: Record<Locale, { cards: string }> = {
  en: { cards: "Cards to cite" },
  fr: { cards: "Cartes à citer" },
};

const list = h("ul", {
  class: "find-results card-complete",
  id: "card-complete",
  role: "listbox",
  "aria-label": WORDS[locale].cards,
});

/** The list offered: for which field, from where in it, which cards, and the one chosen. */
type Offered = { field: HTMLTextAreaElement; from: number; cards: Citable[]; at: number };
let offered: Offered | undefined;

/** The project's cards, those of the board shown first, then its open discussions (T432). */
const citable = (): Citable[] => citableOf(shown(), currentBoard()?.id);

/** The field offers the cards as soon as a `#` is typed in it. */
export function completeCards(field: HTMLTextAreaElement): HTMLTextAreaElement {
  field.setAttribute("aria-autocomplete", "list");
  field.addEventListener("input", () => offer(field));
  // Capture puts this before the field's own keys, registered first: Enter writes the card, Escape
  // puts the list away, and neither goes further, not even to the page's own Escape.
  field.addEventListener("keydown", (event) => keys(field, event), { capture: true });
  field.addEventListener("blur", () => putAway());
  return field;
}

function offer(field: HTMLTextAreaElement): void {
  const typed = citing(field.value, field.selectionStart);
  const cards = typed ? answering(citable(), typed.query) : [];
  if (!typed || cards.length === 0) {
    putAway();
    return;
  }
  offered = { field, from: typed.from, cards, at: 0 };
  paint(offered);
}

function keys(field: HTMLTextAreaElement, event: KeyboardEvent): void {
  const now = offered;
  if (now?.field !== field || event.isComposing) return;
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  const plain = !event.shiftKey && !event.metaKey && !event.ctrlKey;
  if (step !== undefined) {
    now.at = (now.at + step + now.cards.length) % now.cards.length;
    paint(now);
  } else if ((event.key === "Enter" || event.key === "Tab") && plain) write(now, now.at);
  else if (event.key === "Escape") putAway();
  else return;
  event.preventDefault();
  event.stopImmediatePropagation();
}

/** `#ID` in place of what was typed after the `#`, and the caret after it. */
function write({ field, from, cards }: Offered, at: number): void {
  const card = cards[at];
  if (!card) return;
  field.setRangeText(`#${card.id} `, from, field.selectionStart, "end");
  putAway();
  // Said as typed: the field keeps its draft.
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

function paint(now: Offered): void {
  const { field, cards, at } = now;
  list.replaceChildren(
    ...cards.map((card, n) =>
      h(
        "li",
        {
          id: `card-complete-${n}`,
          class: "find-hit",
          role: "option",
          "aria-selected": String(n === at),
          // Pressed, the field keeps the keyboard: the card is written there.
          onpointerdown: (event: Event) => {
            event.preventDefault();
            write(now, n);
          },
        },
        h("span", { class: "find-hit-id" }, `#${card.id}`),
        h("span", { class: "find-hit-name" }, card.label),
      ),
    ),
  );
  const box = field.getBoundingClientRect();
  list.style.left = `${box.left}px`;
  list.style.top = `${box.bottom + 2}px`;
  list.style.minWidth = `${box.width}px`;
  if (!list.isConnected) document.body.append(list);
  // Pointed at only while it is in the page: an id the page lacks is no list. A text field takes no
  // aria-expanded: the list it controls and the card chosen in it say enough (S471, T556).
  field.setAttribute("aria-controls", list.id);
  field.setAttribute("aria-activedescendant", `card-complete-${at}`);
}

function putAway(): void {
  if (!offered) return;
  offered.field.removeAttribute("aria-activedescendant");
  offered.field.removeAttribute("aria-controls");
  offered = undefined;
  list.remove();
}

// Placed once under the field: the panel or the page moving would leave it behind, so it goes.
document.addEventListener(
  "scroll",
  (event) => {
    // The list's own scroll, or the field's as it grows, leaves it in place.
    if (event.target !== list && event.target !== offered?.field) putAway();
  },
  { capture: true },
);
window.addEventListener("resize", () => putAway());
