/**
 * The links of the card chosen, in its Detail tab (S310): each one it leads by
 * or comes by, with the card at its other end, Name, Reverse and Remove. The board
 * offers a link to the pointer only; here the keyboard reaches it. Name opens a
 * field in the row: Enter keeps the words, emptied they come off, Escape leaves
 * the name as it was, and the keyboard goes back to Name.
 */
import { h } from "./dom.ts";
import { kindButton } from "./link-kind.ts";
import { reverseButton } from "./link-reverse.ts";
import type { LinkRow } from "./link-rows.ts";
import { t } from "./locale.ts";
import { currentBoard, send } from "./store.ts";

const keyOf = (r: { src: string; dst: string }): string => `${r.src}\u0000${r.dst}`;

/** The link being named, and the one whose Name takes the keyboard back. */
let naming: LinkRow | undefined;
let back: string | undefined;
/** The link just turned round: its Reverse keeps the keyboard, on the row redrawn the other way. */
let turned: string | undefined;
/** The row whose link just lost or took its direction (T332): the keyboard stays on its button. */
let kinded: string | undefined;
/**
 * The list on screen: the panel repaints only when the card changes, so the
 * list redraws itself as a name is begun or left.
 */
let shown:
  | { list: HTMLElement; rows: readonly LinkRow[]; live: boolean; choose: (id: string) => void }
  | undefined;

function redraw(): void {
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

function stopNaming(): void {
  back = naming && keyOf(naming);
  naming = undefined;
  redraw();
}

function startNaming(r: LinkRow): void {
  naming = r;
  field.value = r.label ?? "";
  field.setAttribute("aria-label", t.linkNameOf(r.src, r.dst));
  redraw();
}

/** The card's links, under a heading; none, nothing. The card at a link's other end is chosen by a click (T328). */
export function linkSection(
  rows: readonly LinkRow[],
  live: boolean,
  heading: string,
  choose: (id: string) => void,
): HTMLElement | false {
  if (naming && !rows.some((r) => keyOf(r) === keyOf(naming as LinkRow))) naming = undefined;
  // A reverse refused, or another card chosen before it came back: no row is waiting for the keyboard.
  if (turned && !rows.some((r) => keyOf(r) === turned)) turned = undefined;
  if (rows.length === 0) return false;
  const held = heldButton();
  shown = { list: h("ul", { class: "link-rows" }), rows, live, choose };
  redraw();
  if (held) giveBack(held);
  return h("section", { class: "card-panel-links", "aria-label": heading }, h("h3", {}, heading), shown.list);
}

/** The button of the list that holds the keyboard, by its link and its place in the row. */
function heldButton(): { key: string; at: number } | undefined {
  const active = document.activeElement;
  const row = active instanceof HTMLButtonElement ? active.closest("li") : null;
  if (!shown || !row || row.parentElement !== shown.list) return undefined;
  const link = shown.rows[[...shown.list.children].indexOf(row)];
  return (
    link && { key: keyOf(link), at: [...row.querySelectorAll("button")].indexOf(active as HTMLButtonElement) }
  );
}

/**
 * The panel rebuilt by a change from the companion, as the name just given coming back (T444): the keyboard
 * goes back to the same button of the same link, once the new list is on screen. A link gone takes it nowhere.
 */
function giveBack(held: { key: string; at: number }): void {
  const list = shown?.list;
  const at = shown?.rows.findIndex((r) => keyOf(r) === held.key) ?? -1;
  const button = list?.children[at]?.querySelectorAll("button")[held.at];
  if (button) queueMicrotask(() => button.isConnected && button.focus());
}

/** Reverse, in a row: the row comes back the other way round, and the keyboard stays on its Reverse. */
function reverseOf(r: LinkRow, id: string): HTMLButtonElement {
  const button = reverseButton(r, { class: "quiet", "aria-describedby": id }, () => {
    turned = keyOf({ src: r.dst, dst: r.src });
  });
  if (turned === keyOf(r)) {
    turned = undefined;
    queueMicrotask(() => button.focus());
  }
  return button;
}

/** No direction, in a row: the row comes back with its link turned, and the keyboard stays on the button. */
function directionOf(r: LinkRow, id: string): HTMLButtonElement {
  const button = kindButton(r, { class: "quiet", "aria-describedby": id }, () => {
    kinded = keyOf(r);
  });
  if (kinded === keyOf(r)) {
    kinded = undefined;
    queueMicrotask(() => button.focus());
  }
  return button;
}

/** One link: an arrow that says which way it goes, the card at its other end, its name, then what can be done. */
function linkItem(r: LinkRow, id: string, live: boolean, choose: (id: string) => void): HTMLElement {
  const end = r.out ? r.dst : r.src;
  const words = h(
    "span",
    { id, class: "link-end" },
    `${r.undirected ? "—" : r.out ? "→" : "←"} `,
    h("button", { type: "button", class: "link-card", onclick: () => choose(end) }, r.other),
    r.label !== undefined && h("span", { class: "hint" }, ` (${r.label})`),
  );
  if (live && naming && keyOf(naming) === keyOf(r)) {
    queueMicrotask(() => field.focus());
    return h("li", {}, words, field);
  }
  const name = h(
    "button",
    { type: "button", class: "quiet", "aria-describedby": id, onclick: () => startNaming(r) },
    t.nameLink,
  );
  if (back === keyOf(r)) {
    back = undefined;
    queueMicrotask(() => name.focus());
  }
  const remove = (): void => {
    const board = currentBoard();
    if (board) void send({ kind: "unlink", board: board.id, src: r.src, dst: r.dst });
  };
  return h(
    "li",
    {},
    words,
    live && name,
    live && reverseOf(r, id),
    live && directionOf(r, id),
    live &&
      h(
        "button",
        { type: "button", class: "quiet danger", "aria-describedby": id, onclick: remove },
        t.removeLink,
      ),
  );
}
