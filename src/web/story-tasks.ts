/**
 * A story chosen again takes its tasks (T636): chosen alone, a click on it or Space once more chooses its tasks with
 * it, those of the board shown; once more again, they go and the story stays chosen. Of several chosen, the story is
 * chosen alone, as by a first click. A double-click names the card and takes no task; a carry, a mark, a key held
 * with the click take none either. Only the tasks drawn are taken: none the label filter hides or a column folds.
 */
import { kinOf } from "../domain/kin.ts";
import { cardOf, onCardKey } from "./card-key.ts";
import { MARKS } from "./card-marks.ts";
import { chooseAll, chooseAlone, chosenCards } from "./chosen-more.ts";
import { drawnOn } from "./lane-fold.ts";
import { currentBoard, isLive, state } from "./store.ts";

/** The story's tasks drawn on the board shown, as ⌘A takes them; none for a card not chosen, or a group's. */
function tasksOf(id: string): string[] {
  const board = currentBoard();
  const kin = board && isLive() && !state.linking && state.selected === id ? kinOf(board, id) : undefined;
  if (!board || !kin || kin.gathered) return [];
  const [tasks, drawn] = [new Set(kin.children), drawnOn(board.id)];
  return board.elements.filter((el) => tasks.has(el.id) && drawn(el)).map((el) => el.id);
}

/** One more choice of the story: chosen alone, its tasks join it; with others, it alone stays. */
function again(id: string): boolean {
  const tasks = tasksOf(id);
  if (tasks.length === 0) return false;
  if (chosenCards(currentBoard()).length === 0) return chooseAll(id, [id, ...tasks]);
  chooseAlone(id);
  return true;
}

/** The story pressed while it was chosen alone: let go where it began, it chooses again. */
let pressed: string | undefined;
/** The story whose tasks the last click took. */
let took: string | undefined;

/** A press on the card itself, with no key: not a mark it wears (≡, notes). */
function plainPress(event: PointerEvent): string | undefined {
  const withKey = event.shiftKey || event.ctrlKey || event.metaKey || event.altKey;
  const onMark = event.target instanceof Element && event.target.closest(MARKS);
  return event.button === 0 && !withKey && !onMark ? cardOf(event.target) : undefined;
}

document.addEventListener(
  "pointerdown",
  (event) => {
    const id = plainPress(event);
    // Of several chosen, the press makes the story alone already (chosen-more.ts): it takes no task.
    const alone = id !== undefined && id === state.selected && chosenCards(currentBoard()).length === 0;
    pressed = alone ? id : undefined;
  },
  true,
);

// Before the board's own pointerup, a card it carries still wears is-dragging: carried, the story takes no task.
document.addEventListener(
  "pointerup",
  () => {
    const id = pressed;
    pressed = undefined;
    if (id === undefined) return;
    took = !document.querySelector("g.card.is-dragging") && again(id) ? id : undefined;
  },
  true,
);

// A double-click names the card: the tasks its first click took go (a pointer event says no count of clicks).
document.addEventListener(
  "dblclick",
  (event) => {
    const story = took;
    took = undefined;
    // The card is painted anew between the clicks: the event aims at what holds both, the pointer at the card.
    if (story !== undefined && cardOf(document.elementFromPoint(event.clientX, event.clientY)) === story)
      chooseAlone(story);
  },
  true,
);

// Space on the story chosen: as a click on it, and with others chosen, it alone.
onCardKey(" ", (event, id) => !event.shiftKey && id === state.selected && again(id));
