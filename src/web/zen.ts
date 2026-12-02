/**
 * Zen: the board alone, to think about one subject. The bars step aside and come
 * back while the keyboard is in them; the side panels are put away by the folds
 * of main.ts, which ask `on`. What Claude does stays, a word in a corner, so the
 * turn is never lost. Every gesture still works: only what is shown changes, on
 * this page alone, and this browser keeps it.
 */
import type { Locale } from "../domain/i18n.ts";
import { keysInRow } from "./chords.ts";
import { type Child, h } from "./dom.ts";
import { locale, t } from "./locale.ts";

const WORDS: Record<Locale, { enter: string; leave: string }> = {
  en: { enter: "Zen: the board alone, the rest steps aside", leave: "Leave zen" },
  fr: { enter: "Zen : le tableau seul, le reste s'efface", leave: "Quitter le zen" },
};
const w = WORDS[locale];
const KEPT = "sideco.zen";
const KEYS = ["B", "Z"] as const;
const KEY = keysInRow(...KEYS);

export interface Zen {
  /** In the top bar: into zen. */
  enter: HTMLButtonElement;
  /** In a corner, shown in zen only: out of it. */
  leave: HTMLButtonElement;
  readonly on: boolean;
  toggle(): void;
}

/** What this browser kept: zen at the last visit, or not. */
function kept(): boolean {
  try {
    return localStorage.getItem(KEPT) === "1";
  } catch {
    return false;
  }
}

/** A button that toggles zen: its words with its keys in its tooltip, B then Z (T353). */
const zenButton = (look: string, words: string, ...shown: Child[]): HTMLButtonElement =>
  h("button", { type: "button", class: look, title: t.withKey(words, KEY) }, ...shown) as HTMLButtonElement;

/** `changed` runs after each toggle: the folds of the side panels follow. */
export function mountZen(app: HTMLElement, changed: () => void): Zen {
  let on = kept();
  const enter = zenButton("zen-enter", w.enter, "Zen");
  const leave = zenButton(
    "zen-exit quiet",
    w.leave,
    w.leave,
    h("kbd", { "aria-hidden": "true" }, KEYS.join(" ")),
  );
  enter.onclick = toggle;
  leave.onclick = toggle;

  function paint(): void {
    app.classList.toggle("zen", on);
    enter.setAttribute("aria-pressed", String(on));
    leave.hidden = !on;
  }

  function toggle(): void {
    on = !on;
    try {
      localStorage.setItem(KEPT, on ? "1" : "0");
    } catch {
      // Kept for this page only.
    }
    paint();
    changed();
    // The keyboard never stays on what just went out of sight.
    const held = document.activeElement;
    if (on && held !== leave && held?.closest("header, footer, aside")) leave.focus();
    else if (!on && held === leave) enter.focus();
  }

  paint();
  return {
    enter,
    leave,
    get on() {
      return on;
    },
    toggle,
  };
}
