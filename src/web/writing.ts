/**
 * The page tells the companion where the human is writing (T449): a reply in a
 * thread, a new note, the detail or the title of a card. It says so as the
 * words begin, again while they go on, and that it stopped once they are sent,
 * emptied, left, or alone for 30 s. Claude is told it, and does not close a
 * thread under them. Nothing of it enters the journal.
 */
import { writingKey as keyOf, type Writing as Where } from "../domain/writing.ts";
import { currentBoard, isLive, state } from "./store.ts";

/** Words left this long without a key are no longer being written. */
export const IDLE_MS = 30_000;
/** While the keys go on, the companion is told again this often: it forgets a tab that says nothing. */
const AGAIN_MS = 10_000;

/** This tab, among the others open on the project. */
const tab = crypto.randomUUID();
let said: { key: string; at: number } | undefined;
let idle: ReturnType<typeof setTimeout> | undefined;

/**
 * Where a field writes, by its name, and what it is on by its `data-on` or `data-note` (T552): undefined for a
 * field the agent has no use to know of.
 */
function whereOf(target: EventTarget | null): Where | undefined {
  if (!(target instanceof HTMLTextAreaElement)) return undefined;
  const board = currentBoard()?.id;
  if (!board) return undefined;
  const card = state.selected ?? undefined;
  if (target.name.startsWith("reply-"))
    return { board, what: "reply", on: target.name.slice("reply-".length) };
  // A card's sheet writes its note on the card (T552); the Notes tab, on the board.
  if (target.name === "note")
    return { board, what: "note", ...(target.dataset.on && { on: target.dataset.on }) };
  if (target.name === "detail" && card) return { board, what: "detail", on: card };
  // The editor on the board writes a card's title, or a note on a card or a link (T552).
  if (target.classList.contains("card-editor")) {
    if (target.dataset.note) return { board, what: "note", on: target.dataset.note };
    if (card) return { board, what: "title", on: card };
  }
  return undefined;
}

function tell(body: Where | Record<string, never>): void {
  if (!isLive()) return;
  void fetch("api/writing", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ tab, ...body }),
  }).catch(() => {});
}

function begin(where: Where): void {
  const key = keyOf(where);
  const now = Date.now();
  if (said?.key !== key || now - said.at >= AGAIN_MS) {
    said = { key, at: now };
    tell(where);
  }
  clearTimeout(idle);
  idle = setTimeout(end, IDLE_MS);
}

function end(): void {
  clearTimeout(idle);
  if (!said) return;
  said = undefined;
  tell({});
}

/** Follows every field of the page at once, from the document: the panels keep their own code. */
export function watchWriting(): void {
  document.addEventListener("input", (event) => {
    const where = whereOf(event.target);
    if (!where) return;
    if ((event.target as HTMLTextAreaElement).value.trim() === "") end();
    else begin(where);
  });
  // Sent: Enter without Shift sends these fields, but a detail, where it breaks the line; ⌘↵ sends them all.
  document.addEventListener(
    "keydown",
    (event) => {
      const where = said && !event.isComposing ? whereOf(event.target) : undefined;
      if (!where) return;
      const enter = event.key === "Enter" && !event.shiftKey;
      const sends = enter && (event.metaKey || event.ctrlKey || where.what !== "detail");
      if (event.key === "Escape" || sends) end();
    },
    true,
  );
  // Left: unless a repaint only put the same field back, the keyboard in it again (the notes do).
  document.addEventListener("focusout", (event) => {
    if (!said || !whereOf(event.target)) return;
    setTimeout(() => {
      const back = whereOf(document.activeElement);
      if (said?.key !== (back && keyOf(back))) end();
    });
  });
  window.addEventListener("pagehide", end);
}
