/**
 * Several cards chosen at once (S333, its first slice). X keeps the card
 * chosen as the keyboard moves on to the next, which is chosen in turn; Shift
 * and a click adds a card to the one chosen, or takes it out. A bar over the
 * board says how many are chosen and what can be done with them all: marked
 * done, removed. What is done to them is one gesture: one Undo takes it back.
 * A card pressed alone, or the choice left, lets them all go.
 */
import type { Command } from "../domain/commands.ts";
import { findFormat, hasColumns, isDone, laneName, lanesOf } from "../domain/formats.ts";
import { headOf, kinOf, toJoin } from "../domain/kin.ts";
import { hasLabel, normalLabel } from "../domain/labels.ts";
import { type Board, findElement } from "../domain/workspace.ts";
import { askBoardFrom, NEW_BOARD, newBoardOption } from "./board-from-chosen.ts";
import { cardOf } from "./card-key.ts";
import { type Act, WORDS } from "./chosen-words.ts";
import { h, region } from "./dom.ts";
import { foldDrops } from "./fold-attach.ts";
import { keptByFilter } from "./label-filter.ts";
import { foldedOn } from "./lane-fold.ts";
import { laneOptions, toBoard } from "./lane-options.ts";
import { locale } from "./locale.ts";
import { changed, currentBoard, isLive, send, sendTogether, state } from "./store.ts";

const w = WORDS[locale];

/** What the bar says and its buttons, drawn again as the choice changes; the field beside them is never drawn again. */
const chosenSays = h("div", { class: "chosen-says" });
export const chosenBar = h("div", { class: "chosen-bar", hidden: true }, chosenSays);

/** The cards kept chosen whatever the keyboard moves to, on the board they were kept on. */
const kept = new Set<string>();
let keptOn: string | undefined;
/** The cards the last Shift+Space chose: the next one replaces them. */
let ranged: string[] = [];

/** Lets every card kept go, and the range of the last Shift+Space with them. */
function letGoKept(): void {
  kept.clear();
  ranged = [];
}
let speak: (words: string) => void = () => {};

/**
 * Every card chosen on the board shown: those kept, then the one chosen. One card alone is no choice of several.
 * F points at them all (T340). Not a pure read: it forgets the cards gone, and a choice made on another board.
 */
export function chosenCards(board: Board | undefined): string[] {
  if (!board || !state.selected || board.id !== keptOn) letGoKept();
  const there = (id: string): boolean => board?.elements.some((e) => e.id === id) ?? false;
  for (const id of kept) if (!there(id)) kept.delete(id);
  const ids = new Set(kept);
  if (state.selected && there(state.selected)) ids.add(state.selected);
  return kept.size > 0 && ids.size > 1 ? [...ids] : [];
}

/** The card a gesture asked the detail of (I, ≡, T, E): read before the one chosen first, while it stays chosen. */
let asked: string | undefined;

/** Keeps the card a gesture asked the detail of, and gives it back. */
export function askDetail(id: string): string {
  asked = id;
  return id;
}

/** The card the Detail tab reads: of several chosen, the one asked for, else the one chosen first (T342). */
export function cardRead(board: Board | undefined): string | null {
  const ids = chosenCards(board);
  return (asked !== undefined && ids.includes(asked) ? asked : ids[0]) ?? state.selected;
}

/** Keeps the card among those chosen, with the one chosen, or lets it go. False when there is no card chosen. */
function toggle(id: string): boolean {
  const board = currentBoard();
  if (!board || !isLive() || !state.selected || state.linking) return false;
  chosenCards(board);
  keptOn = board.id;
  // A new choice of several reads the card chosen first, not one asked for before it.
  if (kept.size === 0) asked = undefined;
  const was = kept.delete(id);
  // The card chosen first is told first.
  if (!was) kept.add(state.selected).add(id);
  speak((was ? w.out : w.added)(id, new Set([...kept, state.selected]).size));
  changed();
  return true;
}

/** Does it to every card chosen, as one gesture. False when fewer than two are chosen. */
function act(what: Act): boolean {
  const board = currentBoard();
  const ids = chosenCards(board);
  if (!board || ids.length === 0 || !isLive()) return false;
  const all = ids.every((id) => {
    const element = board.elements.find((e) => e.id === id);
    return element !== undefined && isDone(board, element);
  });
  const commands = ids.map(
    (id): Command =>
      what === "remove"
        ? { kind: "remove", board: board.id, id }
        : { kind: "mark", board: board.id, id, done: !all },
  );
  void sendTogether(commands).then((answer) => {
    // The bar that is not drawn again has no button to give the keyboard to.
    if (answer === undefined || what === "remove") moved = false;
    if (answer === undefined) return;
    if (what === "remove") letGoKept();
    speak(w.did(what, ids.length));
    changed();
  });
  return true;
}

/**
 * A card pressed alone is chosen alone, even the one the others were chosen with; one of them carried
 * takes them all (T341): the choice is let go only once the press ends where it began.
 */
function aloneUnlessCarried(pressed: string): void {
  const alone = (): void => {
    letGoKept();
    changed();
  };
  if (!chosenCards(currentBoard()).includes(pressed)) {
    alone();
    return;
  }
  // As the board decided: before its own pointerup, a card it carries still wears is-dragging.
  const ended = new AbortController();
  const end = (event: Event): void => {
    ended.abort();
    if (event.type === "pointerup" && !document.querySelector("g.card.is-dragging")) alone();
  };
  for (const type of ["pointerup", "pointercancel"])
    document.addEventListener(type, end, { capture: true, signal: ended.signal });
}

// Before the board takes the press for a card to carry: Shift and a click choose one more.
document.addEventListener(
  "pointerdown",
  (event) => {
    const pressed = event.button === 0 ? cardOf(event.target) : undefined;
    if (pressed && !event.shiftKey) anchor = pressed;
    if (pressed && !event.shiftKey && kept.size > 0) aloneUnlessCarried(pressed);
    const id = event.shiftKey ? pressed : undefined;
    if (!id || id === state.selected || !toggle(id)) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    // The click that follows is not the board's either: it would open what the card wears.
    document.addEventListener("click", (click) => click.stopImmediatePropagation(), {
      capture: true,
      once: true,
    });
  },
  true,
);

const KEYS: Record<string, Act> = { d: "done", D: "done", Delete: "remove", Backspace: "remove" };

/** M, with several chosen: the keyboard on the menu that moves them to a column, opened (T339). */
function menuKey(key: string): boolean {
  if ((key !== "m" && key !== "M") || chosenCards(currentBoard()).length === 0 || laneMenu.hidden)
    return false;
  laneMenu.focus();
  openLaneMenu();
  return true;
}

/** Opens the menu where the browser lets a key do it; elsewhere the keyboard is on it, and the arrows open it. */
function openLaneMenu(): void {
  try {
    laneMenu.showPicker?.();
  } catch {}
}

/** The cards of the column of this card, in their order; none on a board that has no columns. */
function laneCards(board: Board, id: string): string[] {
  // Columns only, as on a kanban or a retro: a timeline's or a diagram's cards are all in one lane, "".
  const lane = hasColumns(findFormat(board.format)) ? findElement(board, id)?.lane : undefined;
  return lane ? board.elements.filter((e) => e.lane === lane).map((e) => e.id) : [];
}

/** Chooses them, after the one chosen first, as one choice of several. */
function keep(board: Board, first: string, ids: readonly string[], said: string): boolean {
  chosenCards(board);
  keptOn = board.id;
  kept.add(first);
  for (const id of ids) kept.add(id);
  speak(w.added(said, chosenCards(board).length));
  changed();
  return true;
}

/** Every card of the column of this one chosen, by ⌘A or C then A (T339, T353). */
export function chooseColumn(id: string): boolean {
  const board = currentBoard();
  const cards = board && isLive() && !state.linking ? laneCards(board, id) : [];
  return board !== undefined && chooseThese(board, id, cards);
}

/** The cards `ids` chosen, the keyboard staying on `id`: an activity's or a lane's stories (T400). */
export function chooseAll(id: string, ids: readonly string[]): boolean {
  const board = currentBoard();
  return board !== undefined && chooseThese(board, id, ids);
}

/** These cards chosen anew, the keyboard staying on `on`; none for fewer than two, or the past, or a link drawn. */
function chooseThese(board: Board, on: string, cards: readonly string[]): boolean {
  if (!isLive() || state.linking || cards.length < 2) return false;
  letGoKept();
  asked = undefined;
  state.selected = anchor = on;
  return keep(board, on, cards, on);
}

/** Where Shift+Space counts from: the card last chosen by Space or a click; the card chosen follows the arrows. */
let anchor: string | undefined;

/** Shift+Space on a card: every card from the anchor to this one, in their column (T339); elsewhere, this one. */
function extendTo(id: string): boolean {
  const board = currentBoard();
  if (!board || !state.selected || !isLive() || state.linking) return false;
  const cards = laneCards(board, id);
  // The anchor counts while it is in the column; else the card chosen does, and becomes the anchor.
  const from = anchor !== undefined && cards.includes(anchor) ? anchor : state.selected;
  const [i, j] = [cards.indexOf(from), cards.indexOf(id)];
  if (i < 0 || j < 0) return id !== state.selected && toggle(id);
  // On the anchor itself: the range it made is let go, the anchor alone stays chosen.
  if (from === id) return ranged.length > 0 && shrinkToAnchor();
  // The range is made anew, the cards chosen one by one kept: a Shift+Space nearer the anchor makes it smaller.
  for (const card of ranged) kept.delete(card);
  ranged = cards.slice(Math.min(i, j), Math.max(i, j) + 1);
  asked = undefined;
  anchor = from;
  state.selected = id;
  return keep(board, from, ranged, id);
}

function shrinkToAnchor(): boolean {
  for (const card of ranged) kept.delete(card);
  ranged = [];
  changed();
  return true;
}

/**
 * ⌘A or Ctrl+A on a card: its column; once more, the column all chosen, or on a board of no columns, every card
 * drawn: none of a folded column, none the label filter hides (T354). On a card of a column, ⌘A never selects the
 * page's text, even when nothing can be chosen.
 */
function chordKey(event: KeyboardEvent, on: string): boolean {
  const board = currentBoard();
  if (event.key.toLowerCase() !== "a" || event.shiftKey || !board) return false;
  const column = laneCards(board, on);
  const all = chosenCards(board);
  if (column.length > 1 && !column.every((id) => all.includes(id))) chooseColumn(on);
  else {
    const folded = foldedOn(board.id);
    const drawn = board.elements.filter((e) => keptByFilter(e) && !folded.includes(e.lane ?? ""));
    if (
      !chooseThese(
        board,
        on,
        drawn.map((e) => e.id),
      ) &&
      column.length === 0
    )
      return false;
  }
  return true;
}

/** A key alone, or with Shift, on a card. */
function plainKey(event: KeyboardEvent, on: string): boolean {
  if (event.key === " " && event.shiftKey) return extendTo(on);
  if (event.key === " ") anchor = on;
  if (event.key === "x" || event.key === "X") return toggle(on);
  const what = KEYS[event.key];
  return what !== undefined ? act(what) : menuKey(event.key);
}

// Before the card takes the key for itself alone: with several chosen, D and Delete are for them all.
document.addEventListener(
  "keydown",
  (event) => {
    // A question asked in a dialog comes first: the keys are not for the cards behind it.
    if (event.altKey || event.repeat || document.querySelector("dialog[open]")) return;
    const on = cardOf(event.target);
    // On a card only: a key pressed with the keyboard nowhere is not for the cards chosen.
    if (!on) return;
    if (!(event.ctrlKey || event.metaKey ? chordKey(event, on) : plainKey(event, on))) return;
    event.stopImmediatePropagation();
    event.preventDefault();
  },
  true,
);

/** What is written here is a label for every card chosen (S333): several by commas, as in the Detail tab. */
const labelField = h("input", {
  class: "chosen-label",
  type: "text",
  name: "labels",
  autocomplete: "off",
  placeholder: w.labelHint,
  maxlength: 200,
});
chosenBar.append(labelField);

/** Escape empties the field, then leaves it for the card chosen: the choice stays. */
function leaveField(event: KeyboardEvent): void {
  event.preventDefault();
  event.stopPropagation();
  if (labelField.value === "" && state.selected)
    document.querySelector<SVGGElement>(`g.card[data-id="${CSS.escape(state.selected)}"]`)?.focus();
  labelField.value = "";
}

labelField.addEventListener("keydown", (event) => {
  if (event.isComposing) return;
  if (event.key === "Escape") return leaveField(event);
  if (event.key !== "Enter") return;
  event.preventDefault();
  const board = currentBoard();
  const labels = labelField.value.split(",").map(normalLabel).filter(Boolean);
  if (!board || labels.length === 0 || !isLive()) return;
  // Only the cards that lack one of them are written to: what is said and what Undo takes back are the same.
  const ids = chosenCards(board).filter((id) => {
    const element = board.elements.find((e) => e.id === id);
    return element !== undefined && labels.some((label) => !hasLabel(element, label));
  });
  if (ids.length === 0) {
    if (chosenCards(board).length > 0) speak(w.worn(labels.join(", ")));
    labelField.value = "";
    return;
  }
  const commands = ids.map((id): Command => ({ kind: "label", board: board.id, id, labels }));
  void sendTogether(commands).then((answer) => {
    if (answer === undefined) return;
    labelField.value = "";
    speak(w.labelled(labels.join(", "), ids.length));
  });
});

/**
 * The cards chosen are joined to the one of them that takes the others (S327): points of a retro gathered as one
 * idea, in one group (T456); tasks attached to their story, by attach (T455). One gesture, one undo.
 */
function join(): void {
  const board = currentBoard();
  if (!board || !isLive()) return;
  const ids = chosenCards(board);
  const head = headOf(board, ids);
  const others = toJoin(board, ids);
  if (head === undefined || others.length === 0) return;
  // The button pressed goes once they are joined: the keyboard stays in the bar.
  moved = true;
  const gathered = kinOf(board, head).gathered;
  const commands: Command[] = gathered
    ? [{ kind: "gather", board: board.id, ids: [head, ...others] }]
    : others.map((id): Command => ({ kind: "attach", board: board.id, id, parent: head }));
  void sendTogether(commands).then((answer) => {
    if (answer === undefined) moved = false;
    if (answer === undefined) return;
    speak(w.joined(head, others.length, gathered));
    changed();
  });
}

/**
 * The cards chosen go to the column picked here (S333), at its end and in their order, as one gesture. A menu and
 * not a drag: several cards under one pointer is another gesture, and this one is for the keyboard too.
 */
const laneMenu = h("select", { class: "chosen-lane", name: "lane" });
chosenBar.append(laneMenu);
/** The columns the menu lists, as last written: it is written again only when they change. */
let listed = "";

/** Lists the columns of the board in the menu, or hides it where cards are not placed by column. */
function paintLanes(board: Board, cards: number): void {
  const format = findFormat(board.format);
  const lanes = isLive()
    ? lanesOf(board).map((id) => [id, laneName(format, board, id, locale)] as const)
    : [];
  // The other boards of the project take the cards under their ids (T331): a kanban's done cards to its archive.
  const others = isLive() ? state.live.boards.filter((b) => b.id !== board.id) : [];
  laneMenu.hidden = !isLive();
  laneMenu.setAttribute("aria-label", w.lane(cards));
  const now = JSON.stringify([isLive(), lanes, others.map((b) => [b.id, b.title])]);
  if (now === listed) return;
  listed = now;
  laneMenu.replaceChildren(...laneOptions(w, lanes, others, isLive() ? newBoardOption() : undefined));
}

// Shut, a menu takes an arrow or a letter as a choice made on some systems: the cards would go at each key. The
// keys open it; what is picked there is the choice. Escape leaves it for the card: the choice of cards stays.
laneMenu.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    if (state.selected)
      document.querySelector<SVGGElement>(`g.card[data-id="${CSS.escape(state.selected)}"]`)?.focus();
    return;
  }
  if (!event.key.startsWith("Arrow") && event.key.length !== 1) return;
  if (event.key === " " || event.metaKey || event.ctrlKey || event.altKey) return;
  event.preventDefault();
  openLaneMenu();
});

laneMenu.addEventListener("change", () => {
  const board = currentBoard();
  const lane = laneMenu.value;
  const name = laneMenu.selectedOptions[0]?.textContent ?? lane;
  laneMenu.value = "";
  if (!board || lane === "" || !isLive()) return;
  if (lane === NEW_BOARD) return askBoardFrom(board, chosenCards(board), speak);
  const other = toBoard(lane);
  if (other) {
    const ids = chosenCards(board);
    void send({ ...other, board: board.id, ids }).then((answer) => {
      if (answer !== undefined) speak((other.kind === "copy" ? w.copied : w.moved)(name, ids.length));
    });
    return;
  }
  moveChosen(board, lane, name);
});

/** One of the cards chosen let go on another lane takes them all there, where it was let go (T341). */
export function carryChosen(board: Board, id: string, lane: string, before?: string): boolean {
  // Carried along its own column, the card is put in its place alone.
  if (!isLive() || !chosenCards(board).includes(id) || findElement(board, id)?.lane === lane) return false;
  moveChosen(board, lane, laneName(findFormat(board.format), board, lane, locale), before);
  return true;
}

/** The cards chosen go to the lane, from the bar or carried there, as one gesture: one Undo brings them back. */
function moveChosen(board: Board, lane: string, name: string, before?: string): void {
  // Only the cards that are elsewhere: what is said and what Undo takes back are the same.
  const ids = chosenCards(board).filter((id) => board.elements.find((e) => e.id === id)?.lane !== lane);
  if (ids.length === 0) return;
  // Into a block of a folded kanban, each is attached to its story too (T481).
  const commands = foldDrops(
    board,
    ids.map((id): Command => ({ kind: "move", board: board.id, id, lane, ...(before ? { before } : {}) })),
  );
  void sendTogether(commands).then((answer) => {
    if (answer !== undefined) speak(w.moved(name, ids.length));
  });
}

/** A button of the bar was pressed and the bar is to be drawn again: the keyboard follows. */
let moved = false;

interface Bar {
  ids: string[];
  allDone: boolean;
  live: boolean;
  /** The card the others can be joined to, when some are not yet, and whether that gathers them. */
  head?: string;
  gathered?: boolean;
}

const paintBar = region(chosenSays, (m: Bar) => {
  labelField.setAttribute("aria-label", w.label(m.ids.length));
  const button = (words: string, onclick: () => void): HTMLElement =>
    h("button", { type: "button", class: "quiet", onclick }, words);
  const leave = (): void => {
    letGoKept();
    changed();
  };
  // The keyboard follows the button pressed, unless the reader went on to write a label.
  if (moved && document.activeElement !== labelField && document.activeElement !== laneMenu)
    queueMicrotask(() => chosenBar.querySelector("button")?.focus());
  moved = false;
  const all = (what: Act) => (): void => {
    // The button pressed may be drawn again with another word: the keyboard stays in the bar.
    moved = true;
    act(what);
  };
  return [
    h("span", {}, h("strong", {}, w.chosen(m.ids.length)), ` — ${m.ids.join(", ")}`),
    h(
      "span",
      { class: "focus-acts" },
      m.live && button(m.allDone ? w.undone : w.done, all("done")),
      m.live && m.head !== undefined && button(w.join(m.head, m.gathered === true), join),
      m.live && button(w.remove, all("remove")),
      button(w.leave, leave),
    ),
  ];
});

/** Marks the cards chosen beside the first, and shows the bar while several are; call it once the board is painted. */
export function paintChosen(canvas: Element, say: (words: string) => void): void {
  speak = say;
  // A choice let go takes its anchor with it: Shift+Space counts from a card chosen anew.
  if (!state.selected) anchor = undefined;
  const board = currentBoard();
  const ids = chosenCards(board);
  for (const g of canvas.querySelectorAll<SVGGElement>("g.card"))
    g.classList.toggle("is-also", ids.includes(g.dataset.id ?? "") && g.dataset.id !== state.selected);
  chosenBar.hidden = ids.length === 0;
  labelField.hidden = !isLive();
  // What was written for a choice let go is not kept for the next one.
  if (ids.length === 0) labelField.value = "";
  if (!board || ids.length === 0) return;
  const allDone = ids.every((id) => {
    const element = board.elements.find((e) => e.id === id);
    return element !== undefined && isDone(board, element);
  });
  paintLanes(board, ids.length);
  const head = toJoin(board, ids).length > 0 ? headOf(board, ids) : undefined;
  paintBar({
    ids,
    allDone,
    live: isLive(),
    head,
    gathered: head !== undefined && kinOf(board, head).gathered,
  });
}
