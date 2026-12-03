/**
 * The selected card's discussions brought into view in the Notes tab: its first one,
 * once per selection, taken out of main.ts.
 */

let shownFor: string | null = null;

/** Brings the selected card's first discussion into view, once per selection. */
export function revealThreads(notes: HTMLElement, selected: string | null): void {
  if (selected === shownFor) return;
  shownFor = selected;
  notes.querySelector(".thread.is-current")?.scrollIntoView({ block: "nearest" });
}
