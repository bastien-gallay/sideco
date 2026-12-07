/**
 * The right panel in two widths (T514): its own, 340 px, and wide, 40 % of the
 * window up to 600 px, for a long detail or a thread of notes. Offered only where
 * the window has the room, past 1100 px, where the panels no longer fold of
 * themselves; the stylesheet says the widths. The reader's choice is kept by
 * this browser, and the page works the same without it.
 */
import type { Locale } from "../domain/i18n.ts";
import { keysInRow } from "./chords.ts";
import { h } from "./dom.ts";
import { locale, t } from "./locale.ts";

const KEPT = "sideco.wide-right";
/** Past this width the panel can be wide: under it, both panels fold of themselves. */
export const ROOM = window.matchMedia("(min-width: 1101px)");

const WORDS: Record<Locale, { widen: string; narrow: string }> = {
  en: { widen: "Widen the side panel", narrow: "Narrow the side panel" },
  fr: { widen: "Élargir le panneau latéral", narrow: "Rétrécir le panneau latéral" },
};
const w = WORDS[locale];

let wide = (() => {
  try {
    return localStorage.getItem(KEPT) === "true";
  } catch {
    return false;
  }
})();

/** The button beside the fold, in the panel's top corner. */
export const widthButton = h("button", {
  type: "button",
  class: "widen quiet",
  "aria-controls": "panel-right",
  onclick: () => toggleWidth(),
});

/** Whether the reader chose the panel wide. */
export const isWide = (): boolean => wide;

/** The panel wide, or back to its own width; kept by the browser. */
export function toggleWidth(): void {
  wide = !wide;
  try {
    localStorage.setItem(KEPT, String(wide));
  } catch {
    // Kept for this page only.
  }
  paintWidth();
}

/** The work area at the width chosen, and the button saying what a press does. */
export function paintWidth(): void {
  document.querySelector(".work")?.classList.toggle("wide-right", wide);
  widthButton.setAttribute("aria-pressed", String(wide));
  const label = wide ? w.narrow : w.widen;
  widthButton.setAttribute("aria-label", label);
  widthButton.title = t.withKey(label, keysInRow("P", "L"));
  // The arrows point where the edge goes.
  widthButton.textContent = wide ? "⇥" : "⇤";
}
