/**
 * The lines of the Notes tab's threads by the keyboard (S521, T657): ↓ and ↑ go from one line to the next, R
 * answers the thread, Shift+R resolves it and the keyboard goes on to the next line, Escape gives the keyboard to the
 * thread's card, chosen. Alt+Enter in a thread's answer answers and resolves it, as its button does, and the keyboard
 * goes on to the next line (T658). Only in the Notes tab: the keys of a card never fire there (card-key.ts), and a
 * field keeps its letters. It reaches the threads by their markup, as R on a card does (note-keys.ts).
 */
import { focusCardInView } from "./lane-scroll.ts";
import { state } from "./store.ts";

/** The lines of the threads drawn and in sight, top to bottom: a closed thread's are once its list is open. */
const lines = (): HTMLButtonElement[] =>
  [...document.querySelectorAll<HTMLButtonElement>(".notes .thread-line")].filter((line) =>
    line.checkVisibility(),
  );

/** The thread a line opens or folds, and the card it is on. */
function threadOf(line: Element): { id: string; on: string | undefined } | undefined {
  const item = line.closest<HTMLElement>("li.thread");
  const id = item?.dataset.thread ?? item?.dataset.resolved;
  return id ? { id, on: item?.dataset.on } : undefined;
}

/** Once the tab is painted again, two paintings later: `then`. */
const painted = (then: () => void): void => {
  requestAnimationFrame(() => requestAnimationFrame(then));
};

/** The thread's line opened, if it was folded, then `then` once it is drawn open. */
function opened(line: HTMLButtonElement, then: () => void): void {
  if (line.getAttribute("aria-expanded") === "true") {
    then();
    return;
  }
  line.click();
  painted(then);
}

/** The line `step` away from `line`, if there is one. */
function beside(line: HTMLButtonElement, step: number): HTMLButtonElement | undefined {
  const all = lines();
  return all[all.indexOf(line) + step];
}

/** Resolves the thread, by its button, which says first what is typed; the keyboard goes on to the next line. */
function resolve(line: HTMLButtonElement, id: string): void {
  const next = (beside(line, 1) ?? beside(line, -1))?.dataset.focus;
  opened(line, () => {
    document.querySelector<HTMLButtonElement>(`#thread-${CSS.escape(id)} button.thread-resolve`)?.click();
    painted(() => (document.querySelector<HTMLElement>(`[data-focus="${next}"]`) ?? lines()[0])?.focus());
  });
}

/** What a key does on a thread's line; false for a key it leaves to the page. */
function press(event: KeyboardEvent, line: HTMLButtonElement): boolean {
  const thread = threadOf(line);
  if (!thread || event.metaKey || event.ctrlKey || event.altKey) return false;
  const key = event.key;
  if ((key === "ArrowDown" || key === "ArrowUp") && !event.shiftKey) {
    beside(line, key === "ArrowDown" ? 1 : -1)?.focus();
    return true;
  }
  if (key.toLowerCase() === "r" && event.shiftKey) resolve(line, thread.id);
  else if (key === "r")
    opened(line, () =>
      document
        .querySelector<HTMLTextAreaElement>(`.notes textarea[name="reply-${CSS.escape(thread.id)}"]`)
        ?.focus(),
    );
  else if (key === "Escape" && thread.on) {
    // Its card chosen and given the keyboard, where the page would let it go.
    state.selected = thread.on;
    focusCardInView(thread.on);
  } else return false;
  return true;
}

/** Alt+Enter in a thread's answer: the line of its thread, to answer and resolve it from; none for another key. */
function answering(event: KeyboardEvent): HTMLButtonElement | undefined {
  if (event.key !== "Enter" || !event.altKey || event.metaKey || event.ctrlKey || event.shiftKey)
    return undefined;
  const field = (event.target as Element | null)?.closest?.('.notes textarea[name^="reply-"]');
  return field?.closest("li.thread")?.querySelector<HTMLButtonElement>("button.thread-line") ?? undefined;
}

document.addEventListener(
  "keydown",
  (event) => {
    if (event.isComposing) return;
    // Before the field's own Enter, which would send the answer alone; no line break, whatever the layout.
    const from = answering(event);
    const thread = from && threadOf(from);
    if (from && thread) {
      resolve(from, thread.id);
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const line = (event.target as Element | null)?.closest?.<HTMLButtonElement>(".notes button.thread-line");
    if (!line || !press(event, line)) return;
    event.preventDefault();
    event.stopPropagation();
  },
  true,
);
