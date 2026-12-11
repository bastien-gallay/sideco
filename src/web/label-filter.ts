/**
 * The filter by label (S308): a chip pressed, on a card or in the Detail tab,
 * keeps in view the cards that wear its label; another chip pressed adds its
 * label, and the filter keeps the cards that wear one label of each key (S120,
 * keptBy in the domain). The others step back where they
 * are: no card moves, so the board read a moment ago is still the board. The
 * filter is the reader's own, kept while the page is open and from board to
 * board, since a label is the same on all of them. Its words live here, in
 * each language, as messages.ts is at its ceiling.
 */
import type { Locale } from "../domain/i18n.ts";
import { byKey, keptBy, sameLabel } from "../domain/labels.ts";
import { type Chosen, chipText, labelColours } from "../domain/render/labels.ts";
import type { Board } from "../domain/workspace.ts";
import { onCanvasPress } from "./canvas-press.ts";
import { h, region } from "./dom.ts";
import { locale } from "./locale.ts";
import { rovingCard } from "./roving-card.ts";
import { currentBoard, shown } from "./store.ts";

interface Words {
  filter: string;
  count: (shown: number, of: number) => string;
  clear: string;
  /** The name of a chip's button: what pressing it does. */
  only: (label: string) => string;
  /** The name of a chip's button in the bar: it takes its label off the filter. */
  off: (label: string) => string;
  cleared: string;
  or: string;
  and: string;
}

const WORDS: Record<Locale, Words> = {
  en: {
    filter: "Filter",
    count: (shown, of) => `${shown} of ${of} card${of > 1 ? "s" : ""}`,
    clear: "Show all",
    only: (label) => `Filter by the label ${label}`,
    off: (label) => `Take ${label} off the filter`,
    cleared: "Filter off: every card is shown",
    or: "or",
    and: "and",
  },
  fr: {
    filter: "Filtre",
    count: (shown, of) => `${shown} carte${shown > 1 ? "s" : ""} sur ${of}`,
    clear: "Tout montrer",
    only: (label) => `Filtrer par l'étiquette ${label}`,
    off: (label) => `Retirer ${label} du filtre`,
    cleared: "Filtre levé : toutes les cartes sont montrées",
    or: "ou",
    and: "et",
  },
};
const w = WORDS[locale];

/** The labels the reader filters by, in the order pressed; none, no filter. */
let labels: string[] = [];
/** The same, by key: grouped once as they change, not for each card at each paint. */
let groups: string[][] = [];
let hooks: { changed: () => void; speak: (words: string) => void } = { changed: () => {}, speak: () => {} };

/** Over the board while a filter holds: its labels, how many cards it keeps, and the way back. */
export const filterBar = h("div", { class: "filter-bar", hidden: true });

export const filteredBy = (by: string): boolean => labels.some((own) => sameLabel(own, by));
/** Whether the filter, if one holds, leaves this card drawn. */
export const keptByFilter = (e: { labels?: readonly string[] }): boolean => keptBy(e, groups);
export const filterName = (by: string): string => w.only(chipText(by));

/** Adds this label to the filter; pressed again, the same label lets go, the others staying. */
export function toggleLabelFilter(by: string): void {
  said(filteredBy(by) ? labels.filter((own) => !sameLabel(own, by)) : [...labels, by]);
}

/** Every label off at once: every card is shown. */
function clearFilter(): void {
  said([]);
}

/** The filter now holds these labels: said as it reads, "or" within a key, "and" between keys. */
function said(now: string[]): void {
  labels = now;
  groups = byKey(now);
  const board = currentBoard();
  if (labels.length === 0) hooks.speak(w.cleared);
  else if (board) hooks.speak(`${w.filter} ${spoken()}: ${count(board, keptOf(board).size)}`);
  hooks.changed();
}

const spoken = (): string => groups.map((any) => any.map(chipText).join(` ${w.or} `)).join(`, ${w.and} `);
const keptOf = (board: Board): Set<string> => new Set(board.elements.filter(keptByFilter).map((e) => e.id));
const count = (board: Board, kept: number): string => w.count(kept, board.elements.length);

/**
 * A chip of a card is pressed where the pointer went down and stayed. A card
 * carried by its chip is a move, wherever it is let go; a card pressed to end a
 * link is the link's; the second press of a double click is the rename's.
 */
export function mountLabelFilter(canvas: HTMLElement, on: typeof hooks): void {
  hooks = on;
  onCanvasPress(canvas, (under) => {
    const chip = under?.closest<SVGGElement>(".card-chip");
    if (chip?.dataset.label) toggleLabelFilter(chip.dataset.label);
  });
  // The bar goes with the filter: the keyboard that emptied it goes back to the board, not nowhere.
  filterBar.addEventListener("click", () => {
    if (labels.length === 0) (rovingCard() ?? canvas.querySelector<SVGGElement>("g.card"))?.focus();
  });
}

/** Each label a chip that takes it off; a chip taken off gives the keyboard to "Show all". */
const paintBar = region(
  filterBar,
  (m: { labels: string[]; count: string; colours?: Chosen }) => [
    h(
      "span",
      { class: "filter-what" },
      `${w.filter} `,
      ...m.labels.map((label) => {
        const { fill, ink } = labelColours(label, m.colours);
        return h(
          "button",
          {
            type: "button",
            class: "label-chip filter-off",
            "data-focus": `filter-off:${label}`,
            style: `background:${fill};color:${ink}`,
            title: w.off(chipText(label)),
            "aria-label": w.off(chipText(label)),
            onclick: () => toggleLabelFilter(label),
          },
          chipText(label),
          h("span", { "aria-hidden": "true" }, " ×"),
        );
      }),
      h("span", { class: "filter-count" }, m.count),
    ),
    h(
      "button",
      { type: "button", class: "quiet", "data-focus": "filter-clear", onclick: clearFilter },
      w.clear,
    ),
  ],
  { fallback: () => filterBar.querySelector<HTMLElement>('[data-focus="filter-clear"]') },
);

/**
 * After the board is drawn: the cards the filter leaves out step back, the links to them too (S118), and the bar
 * says how many stay. A link between two cards it keeps stays whole.
 */
export function paintLabelFilter(board: Board | undefined, canvas: HTMLElement): void {
  const on = board !== undefined && labels.length > 0;
  filterBar.hidden = !on;
  const kept = on ? keptOf(board) : new Set<string>();
  if (on) paintBar({ labels, count: count(board, kept.size), colours: shown().colours });
  const out = (id: string | undefined): boolean => on && !kept.has(id ?? "");
  for (const g of canvas.querySelectorAll<SVGGElement>("g.card"))
    g.classList.toggle("is-filtered-out", out(g.dataset.id));
  for (const g of canvas.querySelectorAll<SVGGElement>("g.conn"))
    g.classList.toggle("is-filtered-out", out(g.dataset.src) || out(g.dataset.dst));
  // The chips of the Detail tab say which hold, without a repaint that would take the keyboard off them.
  for (const chip of document.querySelectorAll<HTMLElement>(".label-filter-by"))
    chip.setAttribute("aria-pressed", String(filteredBy(chip.dataset.label ?? "")));
}
