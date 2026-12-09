/**
 * The field a word for Claude is typed in: one line at rest, room for several
 * once it has the keyboard. Enter sends the form, Shift+Enter breaks the line.
 * An image pasted in it reaches Claude by its path; `say` tells a refusal (T346).
 */
import { completeCards } from "./card-complete.ts";
import { h, type Props } from "./dom.ts";
import { OWN_CHORD } from "./own-chord.ts";
import { pasteImages } from "./paste-image.ts";
import { rovingCard } from "./roving-card.ts";

export function messageField(
  placeholder: string,
  label: string,
  say: (text: string) => void,
): HTMLTextAreaElement {
  const field = h("textarea", {
    name: "message",
    rows: 1,
    placeholder,
    "aria-label": label,
    maxlength: 1000,
    // Enter, with or without ⌘, sends the form, which hands over.
    [OWN_CHORD]: "",
    onkeydown: (event: Event) => {
      const { key, shiftKey, isComposing } = event as KeyboardEvent;
      if (key !== "Enter" || shiftKey || isComposing) return;
      event.preventDefault();
      field.form?.requestSubmit();
    },
  });
  return pasteImages(field, say);
}

/**
 * Escape leaves a field of the panel for the board, by the keyboard alone (S331):
 * the card chosen, else the one Tab stops at. The words begun stay in the field,
 * and the card stays chosen: the key goes no further. With no card to go to, the key is left alone.
 */
function leaveForBoard(event: KeyboardEvent): void {
  const card = rovingCard();
  if (!card) return;
  event.preventDefault();
  event.stopPropagation();
  // Brought into view if it is not: the keyboard is never on a card out of sight.
  card.focus();
}

/**
 * A field for a few words that may run over several lines: Enter sends them,
 * Shift+Enter breaks the line, and ⌘↵ or Ctrl+Enter sends them then calls
 * `chord`: the chord that hands over anywhere else hands over from here too.
 * Escape leaves it for the board. An image pasted is kept, and `say` tells a refusal (T347).
 */
export function wordsField(
  props: Props,
  words: string,
  oninput: (words: string) => void,
  chord: (sending: boolean) => void,
  say: (text: string) => void,
): HTMLTextAreaElement {
  const field = h("textarea", {
    class: "words",
    [OWN_CHORD]: "",
    rows: 1,
    maxlength: 1000,
    ...props,
    oninput: () => oninput(field.value),
  });
  field.value = words;
  field.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.isComposing) leaveForBoard(event);
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    // Whether there were words to send: an empty field hands over at once (T407).
    const sending = field.value.trim() !== "";
    field.form?.requestSubmit();
    if (event.metaKey || event.ctrlKey) chord(sending);
  });
  // A # offers the project's cards (T344).
  return pasteImages(completeCards(field), say);
}
