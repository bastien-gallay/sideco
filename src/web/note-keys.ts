/**
 * R on a card answers its note (T339): the Notes tab opens, the keyboard in the answer of the note that waits
 * for the reader, else its first open one; Shift+R resolves it, as its button does, with what is typed said first.
 * Held apart from board-view.ts and main.ts, at their ceilings: it reaches the Notes tab by its markup,
 * `#tab-notes`, a thread's `#thread-<id>` and its answer `reply-<id>`.
 */
import { onCardKey } from "./card-key.ts";
import { discussions } from "./discussions.ts";
import { currentBoard, isLive } from "./store.ts";

/** The open note of the card the keys are for: the one waiting for the reader first. */
function noteOn(id: string): string | undefined {
  const board = currentBoard();
  const open = board ? discussions(board).filter((d) => d.on?.id === id) : [];
  return (open.find((d) => d.waits === "you") ?? open[0])?.id;
}

onCardKey("r", (event, on) => {
  const note = isLive() ? noteOn(on) : undefined;
  if (!note) return false;
  // Resolved by its button, which says first what is typed in its answer.
  if (event.shiftKey)
    document.querySelector<HTMLButtonElement>(`#thread-${CSS.escape(note)} button.thread-resolve`)?.click();
  else {
    document.getElementById("tab-notes")?.click();
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLTextAreaElement>(`.notes textarea[name="reply-${CSS.escape(note)}"]`)
        ?.focus(),
    );
  }
  return true;
});
