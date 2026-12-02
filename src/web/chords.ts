/**
 * Two keys in a row (T353): a leading letter, then the key of what to do. A gesture of the page or of the board
 * takes two letters, so that a letter alone stays for moving about and drawing. A leading letter waits for the
 * very next key: one it knows does its gesture, any other lets the lead go. While it waits, a box says what can
 * follow, so that nothing is to be learnt by heart.
 */
import { h } from "./dom.ts";
import { locale } from "./locale.ts";

/** What the key after a leading letter does. */
export type Follow = (target: EventTarget | null) => unknown;

export interface Lead {
  /** Whether the letter leads here: on the board, or anywhere but a text being typed. */
  leads(target: EventTarget | null): boolean;
  /** The key that follows: its gesture, or undefined for a key the lead does not know. */
  follow(event: KeyboardEvent): Follow | undefined;
  /** What can follow, as the box shows it: a key and its words. */
  hints(): readonly (readonly [string, string])[];
}

/** Two keys pressed one after the other, as titles and the sheet write them: P then H. */
export const keysInRow = (first: string, then: string): string =>
  `${first} ${locale === "fr" ? "puis" : "then"} ${then}`;

/** How long a leading letter waits for its next key. */
const WAIT_MS = 2500;
const leads = new Map<string, Lead>();
let armed: { lead: Lead; until: number } | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

const box = h("div", { class: "chord-hint", role: "status", hidden: true });
document.body.append(box);

/** Gives a letter to lead: `key` lower case, read in either case. */
export function lead(key: string, how: Lead): void {
  leads.set(key, how);
}

function letGo(): void {
  armed = undefined;
  clearTimeout(timer);
  box.hidden = true;
  box.replaceChildren();
}

function arm(key: string, next: Lead): void {
  armed = { lead: next, until: Date.now() + WAIT_MS };
  box.replaceChildren(
    h("kbd", { class: "chord-lead" }, key.toUpperCase()),
    ...next
      .hints()
      .map(([k, words]) =>
        h("span", { class: "chord-follow" }, h("kbd", { class: "chord-key" }, k), ` ${words}`),
      ),
  );
  box.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(letGo, WAIT_MS);
}

document.addEventListener(
  "keydown",
  (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (document.querySelector("dialog[open]")) return;
    const now = armed && Date.now() < armed.until ? armed.lead : undefined;
    if (now || armed) letGo();
    const follow = now?.follow(event);
    // Escape after a leading letter only lets it go.
    if (follow || (now && event.key === "Escape")) {
      follow?.(event.target);
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    const next = leads.get(event.key.toLowerCase());
    if (!next?.leads(event.target)) return;
    arm(event.key, next);
    event.preventDefault();
    event.stopImmediatePropagation();
  },
  true,
);
document.addEventListener("pointerdown", () => armed && letGo(), true);
