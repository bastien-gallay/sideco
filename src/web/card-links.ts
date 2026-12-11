/**
 * The links of the card chosen, in its Detail tab (S310): each one it leads by
 * or comes by, with the card at its other end, Name, Insert a step (a card, on a C4 or classes), Reverse and Remove. The board
 * offers a link to the pointer only; here the keyboard reaches it. Name opens a
 * field in the row: Enter keeps the words, emptied they come off, Escape leaves
 * the name as it was, and the keyboard goes back to Name.
 */
import { h } from "./dom.ts";
import { focusNext, keepingFocus } from "./keep-focus.ts";
import { insertOffer, insertWords } from "./link-insert.ts";
import { kindButton } from "./link-kind.ts";
import { reverseButton } from "./link-reverse.ts";
import type { LinkRow } from "./link-rows.ts";
import { t } from "./locale.ts";
import { currentBoard, send } from "./store.ts";

const keyOf = (r: { src: string; dst: string }): string => `${r.src}\u0000${r.dst}`;
/** A button of a link's row, for the keyboard kept through a repaint (T451): what it does, and its link. */
const buttonFocus = (does: string, r: { src: string; dst: string }): string =>
  `link-${does}:${r.src}>${r.dst}`;

/** The link being named. */
let naming: LinkRow | undefined;
/**
 * The list on screen: the panel repaints only when the card changes, so the
 * list redraws itself as a name is begun or left.
 */
let shown:
  | { list: HTMLElement; rows: readonly LinkRow[]; live: boolean; choose: (id: string) => void }
  | undefined;

/** The rows drawn in the list on screen: begun or left, a name keeps the keyboard by the region's rule (T451). */
function redraw(): void {
  if (shown) keepingFocus(shown.list, drawRows);
}

function drawRows(): void {
  if (!shown) return;
  const { list, rows, live, choose } = shown;
  list.replaceChildren(...rows.map((r, i) => linkItem(r, `card-link-${i}`, live, choose)));
}

/** Made once: the words being typed keep their place through every repaint. */
const field = h("input", { type: "text", name: "link-name", class: "link-name-field", autocomplete: "off" });
field.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    stopNaming();
  } else if (event.key === "Enter") {
    event.preventDefault();
    const board = currentBoard();
    const label = field.value.trim();
    if (board && naming)
      void send({
        kind: "link",
        board: board.id,
        src: naming.src,
        dst: naming.dst,
        ...(label ? { label } : {}),
      });
    stopNaming();
  }
});

/** The name left, its field gives the keyboard back to Name. */
function stopNaming(): void {
  if (naming) focusNext(buttonFocus("name", naming));
  naming = undefined;
  redraw();
}

function startNaming(r: LinkRow): void {
  naming = r;
  field.value = r.label ?? "";
  field.setAttribute("aria-label", t.linkNameOf(r.src, r.dst));
  redraw();
  field.focus();
}

/** The card's links, under a heading; none, nothing. The card at a link's other end is chosen by a click (T328). */
export function linkSection(
  rows: readonly LinkRow[],
  live: boolean,
  heading: string,
  choose: (id: string) => void,
  writing = false,
): HTMLElement | false {
  if (naming && !rows.some((r) => keyOf(r) === keyOf(naming as LinkRow))) naming = undefined;
  if (rows.length === 0) return false;
  // While the card's detail is written, what would take the keyboard from it waits, as focus and piles do.
  shown = { list: h("ul", { class: "link-rows" }), rows, live: live && !writing, choose };
  // Not on the page yet: the panel's own paint keeps the keyboard.
  drawRows();
  return h("section", { class: "card-panel-links", "aria-label": heading }, h("h3", {}, heading), shown.list);
}

/** Reverse, in a row: the row comes back the other way round, and the keyboard goes to its Reverse. */
function reverseOf(r: LinkRow, id: string): HTMLButtonElement {
  return reverseButton(r, rowAttrs(r, id, "reverse"), () =>
    focusNext(buttonFocus("reverse", { src: r.dst, dst: r.src })),
  );
}

/** Insert a step, in the row of a link of a diagram (T694, T693): the new card's editor where the link's "+" is. */
function insertOf(r: LinkRow, id: string): HTMLButtonElement | false {
  // Given up, the keyboard goes back to the card whose links these are.
  const insert = insertOffer(r, r.out ? r.src : r.dst);
  return insert !== undefined && rowButton(r, id, "insert", insertWords(), insert);
}

/** No direction, in a row: the row comes back with its link turned, its button the same, keeping the keyboard. */
function directionOf(r: LinkRow, id: string): HTMLButtonElement {
  return kindButton(r, rowAttrs(r, id, "kind"), () => {});
}

/** What a button of a link's row wears: described by the row's words, keyed for the keyboard kept through a repaint. */
function rowAttrs(r: LinkRow, id: string, does: string, kind = "quiet"): Record<string, string> {
  return { class: kind, "aria-describedby": id, "data-focus": buttonFocus(does, r) };
}

function rowButton(r: LinkRow, id: string, does: string, words: string, onclick: () => void, kind?: string) {
  return h("button", { type: "button", ...rowAttrs(r, id, does, kind), onclick }, words);
}

/** A row's words: what leads to the card at its other end, which a click chooses, then the link's name. */
function endOf(r: LinkRow, id: string, lead: string, choose: (id: string) => void): HTMLElement {
  const end = r.out ? r.dst : r.src;
  // A parent also linked by a relation has two rows: their keys differ.
  const card = {
    type: "button",
    class: "link-card",
    "data-focus": buttonFocus(r.part ? "part-card" : "card", r),
    onclick: () => choose(end),
  };
  return h(
    "span",
    { id, class: "link-end" },
    `${lead} `,
    h("button", card, r.other),
    r.label !== undefined && h("span", { class: "hint" }, ` (${r.label})`),
  );
}

/** One link: an arrow that says which way it goes, the card at its other end, its name, then what can be done. */
function linkItem(r: LinkRow, id: string, live: boolean, choose: (id: string) => void): HTMLElement {
  if (r.part) return partItem(r, id, live, choose);
  const words = endOf(r, id, r.undirected ? "—" : r.out ? "→" : "←", choose);
  if (live && naming && keyOf(naming) === keyOf(r)) return h("li", {}, words, field);
  const remove = (): void => {
    const board = currentBoard();
    if (board) void send({ kind: "unlink", board: board.id, src: r.src, dst: r.dst });
  };
  return h(
    "li",
    {},
    words,
    live && rowButton(r, id, "name", t.nameLink, () => startNaming(r)),
    live && insertOf(r, id),
    live && reverseOf(r, id),
    live && directionOf(r, id),
    live && rowButton(r, id, "remove", t.removeLink, remove, "quiet danger"),
  );
}

/** The card's parent, or one of its parts (T455): the card at the other end, and Detach. */
function partItem(r: LinkRow, id: string, live: boolean, choose: (id: string) => void): HTMLElement {
  const detach = (): void => {
    const board = currentBoard();
    if (board) void send({ kind: "detach", board: board.id, id: r.dst });
  };
  return h(
    "li",
    {},
    endOf(r, id, r.out ? "↳" : t.partOf, choose),
    live && rowButton(r, id, "detach", t.detach, detach),
  );
}
