/**
 * The field of the bar where a label is written for every card chosen (S333): several by commas, as in the Detail
 * tab. Out of chosen-more.ts, which keeps the choice itself (T636).
 */
import type { Command } from "../domain/commands.ts";
import { hasLabel, normalLabel } from "../domain/labels.ts";
import { WORDS } from "./chosen-words.ts";
import { h } from "./dom.ts";
import { locale } from "./locale.ts";
import { currentBoard, isLive, sendTogether, state } from "./store.ts";

const w = WORDS[locale];

/** What the field needs of the choice: the cards chosen, and the voice that says what was done. */
export interface LabelHooks {
  chosen: () => string[];
  say: (words: string) => void;
}

/** Escape empties the field, then leaves it for the card chosen: the choice stays. */
function leaveField(field: HTMLInputElement, event: KeyboardEvent): void {
  event.preventDefault();
  event.stopPropagation();
  if (field.value === "" && state.selected)
    document.querySelector<SVGGElement>(`g.card[data-id="${CSS.escape(state.selected)}"]`)?.focus();
  field.value = "";
}

/** Enter: the labels written go on every card chosen that lacks one of them, as one gesture. */
function labelChosen(field: HTMLInputElement, hooks: LabelHooks): void {
  const board = currentBoard();
  const labels = field.value.split(",").map(normalLabel).filter(Boolean);
  if (!board || labels.length === 0 || !isLive()) return;
  // Only the cards that lack one of them are written to: what is said and what Undo takes back are the same.
  const ids = hooks.chosen().filter((id) => {
    const element = board.elements.find((e) => e.id === id);
    return element !== undefined && labels.some((label) => !hasLabel(element, label));
  });
  if (ids.length === 0) {
    if (hooks.chosen().length > 0) hooks.say(w.worn(labels.join(", ")));
    field.value = "";
    return;
  }
  const commands = ids.map((id): Command => ({ kind: "label", board: board.id, id, labels }));
  void sendTogether(commands).then((answer) => {
    if (answer === undefined) return;
    field.value = "";
    hooks.say(w.labelled(labels.join(", "), ids.length));
  });
}

/** Puts the field in the bar, and gives it: the bar names it and hides it as the choice changes. */
export function mountLabelField(bar: HTMLElement, hooks: LabelHooks): HTMLInputElement {
  const field = h("input", {
    class: "chosen-label",
    type: "text",
    name: "labels",
    autocomplete: "off",
    placeholder: w.labelHint,
    maxlength: 200,
  });
  bar.append(field);
  field.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "Escape") return leaveField(field, event);
    if (event.key !== "Enter") return;
    event.preventDefault();
    labelChosen(field, hooks);
  });
  return field;
}
