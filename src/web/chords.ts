/**
 * Two keys in a row (T353): a leading letter, then the key of what to do. A gesture of the page or of the board
 * takes two letters, so that a letter alone stays for moving about and drawing. A leading letter waits for the
 * very next key: one it knows does its gesture, any other lets the lead go.
 */

/** What the key after a leading letter does; false when it had nothing to do, the key then the page's. */
export type Follow = (target: EventTarget | null, event: KeyboardEvent) => boolean | undefined;

export interface Lead {
  /** Whether the letter leads here: on the board, or anywhere but a text being typed. */
  leads(target: EventTarget | null): boolean;
  /** The key that follows: its gesture, or undefined for a key the lead does not know. */
  follow(event: KeyboardEvent): Follow | undefined;
}

/** How long a leading letter waits for its next key. */
const WAIT_MS = 1500;
const leads = new Map<string, Lead>();
let armed: { lead: Lead; until: number } | undefined;

/** Gives a letter to lead: `key` lower case, read in either case. */
export function lead(key: string, how: Lead): void {
  leads.set(key, how);
}

document.addEventListener(
  "keydown",
  (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (document.querySelector("dialog[open]")) return;
    const now = armed && Date.now() < armed.until ? armed.lead : undefined;
    armed = undefined;
    const follow = now?.follow(event);
    if (follow) {
      follow(event.target, event);
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    const next = leads.get(event.key.toLowerCase());
    if (!next?.leads(event.target)) return;
    armed = { lead: next, until: Date.now() + WAIT_MS };
    event.preventDefault();
    event.stopImmediatePropagation();
  },
  true,
);
