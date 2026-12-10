/**
 * The lines of the Notes tab's threads by the keyboard (S521, T657): ↓ and ↑ go from one line to the next, R
 * answers the thread, Shift+R resolves it and the keyboard goes on to the next line, Escape gives the keyboard to the
 * thread's card, chosen. Alt+Enter in a thread's answer answers and resolves it, as its button does, and the keyboard
 * goes on to the next line (T658). Only in the Notes tab: the keys of a card never fire there (card-key.ts), and a
 * field keeps its letters. It reaches the threads by their markup, as R on a card does (note-keys.ts).
 */
import { readPair } from "../domain/model.ts";
import { focusNext } from "./keep-focus.ts";
import { focusCardInView } from "./lane-scroll.ts";
import { replyField, resolveButton } from "./note-keys.ts";
import { state } from "./store.ts";

/** The lines of the threads drawn and in sight, top to bottom: a closed thread's are once its list is open. */
const lines = (): HTMLButtonElement[] =>
  [...document.querySelectorAll<HTMLButtonElement>(".notes .thread-line")].filter((line) =>
    line.checkVisibility(),
  );

/** The thread a line opens or folds, and what it is on: a card, or a link. */
function threadOf(line: Element): { id: string; on: string | undefined } | undefined {
  const item = line.closest<HTMLElement>("li.thread");
  const id = item?.dataset.thread ?? item?.dataset.resolved;
  return id ? { id, on: item?.dataset.on } : undefined;
}

/** The thread's line opened, if it was folded, then `then` once it is drawn open, two paintings later. */
function opened(line: HTMLButtonElement, then: () => void): void {
  if (line.getAttribute("aria-expanded") === "true") {
    then();
    return;
  }
  line.click();
  requestAnimationFrame(() => requestAnimationFrame(then));
}

/** Resolves the thread, by its button, which says first what is typed; the keyboard goes on to the next line. */
function resolve(line: HTMLButtonElement, id: string): void {
  const all = lines();
  const at = all.indexOf(line);
  const next = (all[at + 1] ?? all[at - 1])?.dataset.focus;
  // The next line takes the keyboard at the paint that draws the thread resolved.
  if (next) focusNext(next);
  opened(line, () => resolveButton(id)?.click());
}

/** What a key does on a thread's line; false for a key it leaves to the page. */
function press(event: KeyboardEvent, line: HTMLButtonElement): boolean {
  const thread = threadOf(line);
  if (!thread || event.metaKey || event.ctrlKey || event.altKey) return false;
  const key = event.key;
  if ((key === "ArrowDown" || key === "ArrowUp") && !event.shiftKey) {
    const all = lines();
    all[all.indexOf(line) + (key === "ArrowDown" ? 1 : -1)]?.focus();
  } else if (key.toLowerCase() === "r" && event.shiftKey) resolve(line, thread.id);
  else if (key === "r") opened(line, () => replyField(thread.id)?.focus());
  else if (key === "Escape" && thread.on) {
    // Its card chosen and given the keyboard, where the page would let it go; a link's, the card it starts from.
    const card = readPair(thread.on)?.src ?? thread.on;
    state.selected = card;
    focusCardInView(card);
  } else return false;
  return true;
}

/** Alt+Enter in a thread's answer: the line of its thread, to answer and resolve it from; none for another key. */
function answering(event: KeyboardEvent): HTMLButtonElement | null {
  if (event.key !== "Enter" || !event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return null;
  const field = (event.target as Element | null)?.closest?.('.notes textarea[name^="reply-"]');
  return field?.closest("li.thread")?.querySelector<HTMLButtonElement>("button.thread-line") ?? null;
}

/** What a key does in the Notes tab; false for a key it leaves alone. */
function handled(event: KeyboardEvent): boolean {
  // Before the field's own Enter, which would send the answer alone; no line break, whatever the layout.
  const from = answering(event);
  const thread = from && threadOf(from);
  if (from && thread) {
    resolve(from, thread.id);
    return true;
  }
  const line = (event.target as Element | null)?.closest?.<HTMLButtonElement>(".notes button.thread-line");
  return line ? press(event, line) : false;
}

document.addEventListener(
  "keydown",
  (event) => {
    if (event.isComposing || !handled(event)) return;
    event.preventDefault();
    event.stopPropagation();
  },
  true,
);
