/**
 * A letter on a card, heard before the board's own keys (T339): for the keys of a card held outside
 * board-view.ts, at its ceiling. Not with ⌘, Ctrl or Alt, not held down, not under a dialog.
 */

/** The card an event happened on, if it did. */
export const cardOf = (target: EventTarget | null): string | undefined =>
  (target as Element | null)?.closest?.<SVGGElement>("g.card")?.dataset.id;

/** Listens to the letter, either case, on a card; `act` answers false for a key it leaves to the board. */
export function onCardKey(letter: string, act: (event: KeyboardEvent, card: string) => boolean): void {
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key.toLowerCase() !== letter || event.ctrlKey || event.metaKey || event.altKey) return;
      const card = cardOf(event.target);
      if (!card || event.repeat || document.querySelector("dialog[open]") || !act(event, card)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true,
  );
}
