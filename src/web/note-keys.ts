/**
 * R on a card answers its note (T339): the Notes tab opens, the keyboard in the answer of the note that waits
 * for the reader, else its first open one; Shift+R resolves it, as its button does, with what is typed said first.
 * Held apart from board-view.ts and main.ts, at their ceilings.
 */
import { currentBoard, isLive, send } from "./store.ts";
import { discussions } from "./view.ts";

/** The open note of the card the keys are for: the one waiting for the reader first. */
function noteOn(id: string): string | undefined {
  const board = currentBoard();
  const open = board ? discussions(board).filter((d) => d.on?.id === id) : [];
  return (open.find((d) => d.waits === "you") ?? open[0])?.id;
}

function resolve(note: string): void {
  const button = document.querySelector<HTMLButtonElement>(
    `#thread-${CSS.escape(note)} button.thread-resolve`,
  );
  const board = currentBoard();
  if (button) button.click();
  else if (board) void send({ kind: "resolve", board: board.id, id: note });
}

document.addEventListener(
  "keydown",
  (event) => {
    if ((event.key !== "r" && event.key !== "R") || event.ctrlKey || event.metaKey || event.altKey) return;
    const on = (event.target as Element | null)?.closest?.<SVGGElement>("g.card")?.dataset.id;
    const note = on && isLive() && !event.repeat ? noteOn(on) : undefined;
    if (!note || document.querySelector("dialog[open]")) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.shiftKey) return resolve(note);
    document.getElementById("tab-notes")?.click();
    requestAnimationFrame(() =>
      document.querySelector<HTMLTextAreaElement>(`textarea[name="reply-${CSS.escape(note)}"]`)?.focus(),
    );
  },
  true,
);
