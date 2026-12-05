/**
 * Undo on a gesture Claude, or another person, changed since (B8, T477): no surprise. The page says what
 * the gesture did and what they did after, then asks. Keeping their change
 * has the focus; undoing anyway is offered only while what it writes is there.
 * Its words, in each language, are in undo-words.ts.
 */
import { type Gesture, goneFrom } from "../domain/undo.ts";
import { findBoard } from "../domain/workspace.ts";
import { h } from "./dom.ts";
import { describeMoment } from "./event-words.ts";
import { locale } from "./locale.ts";
import { readerNow, readerTrail } from "./reader.ts";
import { send, state } from "./store.ts";
import { askWords } from "./undo-words.ts";

/** The reader's latest gesture on `board`, kept or removed: what the next Undo takes back (T473). */
export function lastGesture(board: string): Gesture | undefined {
  return [...state.live.boards, ...state.live.removed]
    .find((b) => b.id === board)
    ?.trails[readerTrail()]?.undo.at(-1);
}

/** The question's own dialog, laid out as the one that asks before removing a board. */
const undoAsk = h("dialog", { class: "sheet undo-ask" });

/** Fills `undoAsk` with the question on `gesture`, opens it, and puts the focus on keeping. */
export function askBeforeUndo(board: string, gesture: Gesture, overwrite: () => void): void {
  if (!undoAsk.isConnected) document.body.append(undoAsk);
  const w = askWords(locale, gesture.blocked, readerNow());
  const said = (seq: number, name: string): string => {
    const event = state.events.find((e) => e.seq === seq);
    return event ? describeMoment(state.events, event, locale, state.live) : name;
  };
  const live = findBoard(state.live, board);
  const possible = live !== undefined && goneFrom(live, gesture) === undefined;
  const answer = (then: () => void) => (): void => {
    undoAsk.close();
    then();
  };
  const keep = h(
    "button",
    {
      type: "button",
      class: "quiet",
      onclick: answer(() => void send({ kind: "undo", board, ifChanged: "keep" })),
    },
    w.keep,
  );
  const theirs = gesture.blocked ? said(gesture.blocked.seq, gesture.blocked.name) : "";
  undoAsk.replaceChildren(
    h("h2", {}, possible ? w.question : w.keep),
    h("ul", {}, h("li", {}, said(gesture.seq, gesture.name)), h("li", {}, theirs)),
    h("p", {}, possible ? w.consequence : w.gone),
    h(
      "div",
      { class: "actions" },
      keep,
      possible
        ? h("button", { type: "button", class: "danger", onclick: answer(overwrite) }, w.anyway)
        : null,
    ),
  );
  undoAsk.showModal();
  keep.focus();
}
