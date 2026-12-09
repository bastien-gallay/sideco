/**
 * A story chosen again takes its tasks (T636): chosen alone, a click on it or Space once more chooses its tasks with
 * it, those of the board shown; once more again, they go and the story stays chosen. Of several chosen, the story is
 * chosen alone, as by a first click. A double-click names the card, the story chosen alone.
 */
import { kinOf } from "../domain/kin.ts";
import { cardOf } from "./card-key.ts";
import { chooseAll, chooseAlone, chosenCards } from "./chosen-more.ts";
import { currentBoard, isLive, state } from "./store.ts";

/** The story's tasks on the board shown; none for a card that is not chosen, or has none. */
function tasksOf(id: string): string[] {
  const board = currentBoard();
  if (!board || !isLive() || state.linking || state.selected !== id) return [];
  return kinOf(board, id).children;
}

/** What one more choice of the story does, from what was chosen before it: its tasks, or it alone. */
function again(id: string, before: readonly string[]): boolean {
  const tasks = tasksOf(id);
  if (tasks.length === 0) return false;
  if (before.length === 0) return chooseAll(id, [id, ...tasks]);
  chooseAlone(id);
  return true;
}

/** The press on the card chosen, as it was: let go unmoved, it chooses again. */
let pressed: { id: string; before: string[]; x: number; y: number } | undefined;

document.addEventListener(
  "pointerdown",
  (event) => {
    const id = event.button === 0 && !event.shiftKey ? cardOf(event.target) : undefined;
    const chosenAlready = id !== undefined && id === state.selected;
    pressed = chosenAlready
      ? { id, before: chosenCards(currentBoard()), x: event.clientX, y: event.clientY }
      : undefined;
  },
  true,
);

// Before the board takes the press for a card carried. Of several chosen, the press made the story alone already
// (chosen-more.ts), and a double-click's second press does so with the tasks its first took: the card is named alone.
document.addEventListener(
  "pointerup",
  (event) => {
    const press = pressed;
    pressed = undefined;
    const still = press && Math.hypot(event.clientX - press.x, event.clientY - press.y) < 4;
    if (press && still && press.before.length === 0) again(press.id, press.before);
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
