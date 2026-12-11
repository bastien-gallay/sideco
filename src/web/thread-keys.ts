/**
 * The lines of the Notes tab's threads by the keyboard (S521, T657), from any button of an open thread too, its card's
 * title, Reply or Resolve, as from its line (S531, T706): ↓ and ↑ go from one line to the next, R
 * answers the thread, Shift+R resolves it and the keyboard goes on to the next line, Escape gives the keyboard to the
 * thread's card, chosen. Alt+Enter in a thread's answer answers and resolves it, as its button does, and the keyboard
 * goes on to the next line (T658). Only in the Notes tab: the keys of a card never fire there (card-key.ts), and a
 * field keeps its letters. It reaches the threads by their markup, as R on a card does (note-keys.ts).
 */
import { readPair } from "../domain/model.ts";
import { focusNext } from "./keep-focus.ts";
import { focusCardInView } from "./lane-scroll.ts";
import { replyField, resolveButton } from "./note-keys.ts";
import { currentBoard, isLive, state } from "./store.ts";

/** The lines of the open threads drawn and in sight, top to bottom: a closed thread draws none. */
const lines = (): HTMLButtonElement[] =>
  [...document.querySelectorAll<HTMLButtonElement>(".notes .thread-line")].filter((line) =>
    line.checkVisibility(),
  );

interface Thread {
  item: HTMLElement;
  id: string;
  on: string | undefined;
}

/** The thread an element is in, a line or an answer, and what it is on: a card, or a link. */
function threadOf(el: Element): Thread | undefined {
  const item = el.closest<HTMLElement>("li.thread");
  const id = item?.dataset.thread ?? item?.dataset.resolved;
  return item && id ? { item, id, on: item.dataset.on } : undefined;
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

/**
 * The line after the thread's, else the one before: read once it is drawn open, the threads sorted again, from its
 * item as drawn now, opening it drew a new one.
 */
function nextLine(thread: Thread): string | undefined {
  const item = document.getElementById(`thread-${thread.id}`) ?? thread.item;
  const others = lines().filter((line) => !item.contains(line));
  const after = others.find((line) => item.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING);
  return (after ?? others.at(-1))?.dataset.focus;
}

/** Resolves the thread, by its button, which says first what is typed; the keyboard goes on to the next line. */
function resolve(thread: Thread, line?: HTMLButtonElement | null): void {
  const close = (): void => {
    // The next line takes the keyboard at the paint that draws the thread resolved.
    const next = nextLine(thread);
    if (next) focusNext(next);
    resolveButton(thread.id)?.click();
  };
  if (line) opened(line, close);
  else close();
}

/** The card the thread is on, if it is still on the board: a link's, the card it starts from. */
function cardOf(thread: Thread): string | undefined {
  const card = readPair(thread.on)?.src ?? thread.on;
  return card && currentBoard()?.elements.some((e) => e.id === card) ? card : undefined;
}

/** ↓ and ↑ on a line: the next line, or the one before; false for another key. */
function step(event: KeyboardEvent, line: HTMLButtonElement): boolean {
  const by = event.shiftKey ? 0 : ({ ArrowDown: 1, ArrowUp: -1 } as Record<string, number>)[event.key];
  if (!by) return false;
  const all = lines();
  all[all.indexOf(line) + by]?.focus();
  return true;
}

/** What a key does on a thread's line; false for a key it leaves to the page. */
function press(event: KeyboardEvent, line: HTMLButtonElement): boolean {
  const thread = threadOf(line);
  if (!thread || event.metaKey || event.ctrlKey || event.altKey) return false;
  if (step(event, line)) return true;
  const key = event.key;
  // A key held does it once: held, Shift+R would resolve thread after thread.
  const r = key.toLowerCase() === "r" && isLive();
  const card = key === "Escape" ? cardOf(thread) : undefined;
  if (!r && !card) return false;
  if (event.repeat) return true;
  if (r && event.shiftKey) resolve(thread, line);
  else if (r) opened(line, () => replyField(thread.id)?.focus());
  else if (card) {
    // Its card chosen and given the keyboard, where the page would let it go.
    state.selected = card;
    focusCardInView(card);
  }
  return true;
}

/**
 * Alt+Enter in a thread's answer: its thread, to answer and resolve, a thread closed while it was answered (held)
 * too; none for another key, or while the field offers its cards, which Enter writes (T344).
 */
function answering(event: KeyboardEvent): Thread | undefined {
  if (event.key !== "Enter" || !event.altKey || event.metaKey || event.ctrlKey || event.shiftKey)
    return undefined;
  const field = (event.target as Element | null)?.closest?.('.notes textarea[name^="reply-"]');
  return field && !field.hasAttribute("aria-controls") ? threadOf(field) : undefined;
}

/** What a key does in the Notes tab; false for a key it leaves alone. */
function handled(event: KeyboardEvent): boolean {
  // Before the field's own Enter, which would send the answer alone; no line break, whatever the layout.
  const thread = answering(event);
  if (thread) {
    if (!event.repeat) resolve(thread, thread.item.querySelector<HTMLButtonElement>("button.thread-line"));
    return true;
  }
  return pressed(event);
}

/** A key on a button of an open thread: done as on its line; a resolved thread, which draws none, does nothing. */
function pressed(event: KeyboardEvent): boolean {
  const button = (event.target as Element | null)?.closest?.(".notes li.thread button");
  const line = button?.closest("li.thread")?.querySelector<HTMLButtonElement>(":scope > button.thread-line");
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
