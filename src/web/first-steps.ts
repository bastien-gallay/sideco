/**
 * The first steps, over the first board a browser opens (T529): three gestures that make the loop with Claude, until
 * the reader closes them. Kept in this browser only, never in the journal: Claude knows nothing of it. Zen hides it,
 * as it hides everything but the board. In English for now, as the rest of the welcome: listed on T529 to translate.
 */
import { h } from "./dom.ts";
import { WELCOMED as KEPT } from "./welcomed-key.ts";

const WORDS = {
  label: "First steps",
  lead: "New here? Three gestures make the loop with Claude:",
  steps: [
    "Select a card and leave a note on it, in the panel on the right.",
    "Send to Claude, at the bottom, hands Claude the turn with what you changed.",
    "? shows every key and gesture.",
  ],
  close: "Got it",
};

/** Whether this browser has closed the first steps, read once; a browser that keeps nothing is not asked again. */
let closed = ((): boolean => {
  try {
    return localStorage.getItem(KEPT) === "1";
  } catch {
    return true;
  }
})();

function close(): void {
  closed = true;
  firstSteps.hidden = true;
  try {
    localStorage.setItem(KEPT, "1");
  } catch {
    // Nothing kept: the steps go away for this visit only.
  }
}

export const firstSteps = h(
  "aside",
  { class: "first-steps", "aria-label": WORDS.label, hidden: true },
  h("p", {}, WORDS.lead),
  h("ol", {}, ...WORDS.steps.map((step) => h("li", {}, step))),
  h("button", { type: "button", onclick: close }, WORDS.close),
);

/** Shown over a board the page can write to, until this browser closes it. */
export function showFirstSteps(onBoard: boolean, live: boolean): void {
  firstSteps.hidden = closed || !onBoard || !live;
}
