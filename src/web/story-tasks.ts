/**
 * A story chosen again takes its tasks (T636): chosen alone, a click on it or Space once more chooses its tasks with
 * it, those of the board shown; once more again, they go and the story stays chosen. Of several chosen, the story is
 * chosen alone, as by a first click. A double-click names the card and takes no task; a carry, a mark, a key held
 * with the click take none either. Only the tasks drawn are taken: none the label filter hides or a column folds.
 */
import { kinOf } from "../domain/kin.ts";
import { findElement } from "../domain/workspace.ts";
import { cardOf } from "./card-key.ts";
import { chooseAll, chooseAlone, chosenCards } from "./chosen-more.ts";
import { keptByFilter } from "./label-filter.ts";
import { foldedOn } from "./lane-fold.ts";
import { currentBoard, isLive, state } from "./store.ts";

/** The story's tasks drawn on the board shown, as ⌘A takes them (T354); none for a card not chosen, or a group. */
function tasksOf(id: string): string[] {
  const board = currentBoard();
  if (!board || !isLive() || state.linking || state.selected !== id) return [];
  const kin = kinOf(board, id);
  if (kin.gathered) return [];
  const folded = foldedOn(board.id);
  const drawn = (task: string): boolean => {
    const el = findElement(board, task);
    return el !== undefined && keptByFilter(el) && !folded.includes(el.lane ?? "");
  };
  return kin.children.filter(drawn);
}

/** What one more choice of the story does, from what was chosen before it: its tasks, or it alone. */
function again(id: string, before: readonly string[]): boolean {
  const tasks = tasksOf(id);
  if (tasks.length === 0) return false;
  if (before.length === 0) return chooseAll(id, [id, ...tasks]);
  chooseAlone(id);
  return true;
}

/** The press on the card chosen, and what was chosen with it: let go where it began, it chooses again. */
let pressed: { id: string; before: string[] } | undefined;
/** The story whose tasks the last click took. */
let took: string | undefined;

/** A press on the card itself, with no key: not a mark it wears (≡, notes). */
function plainPress(event: PointerEvent): string | undefined {
  const plain = event.button === 0 && !(event.shiftKey || event.ctrlKey || event.metaKey || event.altKey);
  const onMark =
    event.target instanceof Element && event.target.closest(".card-detail, .card-detail-hit, .card-notes");
  return plain && !onMark ? cardOf(event.target) : undefined;
}

document.addEventListener(
  "pointerdown",
  (event) => {
    const id = plainPress(event);
    pressed =
      id !== undefined && id === state.selected ? { id, before: chosenCards(currentBoard()) } : undefined;
  },
  true,
);

// Before the board's own pointerup, a card it carries still wears is-dragging: carried, the story takes no task. Of
// several chosen, the press made it alone already (chosen-more.ts).
document.addEventListener(
  "pointerup",
  () => {
    const press = pressed;
    pressed = undefined;
    const carried = document.querySelector("g.card.is-dragging") !== null;
    took =
      press && !carried && press.before.length === 0 && again(press.id, press.before) ? press.id : undefined;
  },
  true,
);

// A double-click names the card: the tasks its first click took go (a pointer event says no count of clicks).
document.addEventListener(
  "dblclick",
  (event) => {
    // The card is painted anew between the clicks: the event aims at what holds both, the pointer at the card.
    const at = cardOf(document.elementFromPoint(event.clientX, event.clientY));
    if (took !== undefined && at === took) chooseAlone(took);
    took = undefined;
  },
  true,
);

// Space on the story chosen: as a click on it.
document.addEventListener(
  "keydown",
  (event) => {
    if (event.key !== " " || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || event.repeat)
      return;
    const id = cardOf(event.target);
    if (id === undefined || id !== state.selected || document.querySelector("dialog[open]")) return;
    if (!again(id, chosenCards(currentBoard()))) return;
    event.stopImmediatePropagation();
    event.preventDefault();
  },
  true,
);
