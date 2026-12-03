/**
 * The selected card's discussions brought into view in the Notes tab: its first one,
 * once per selection, taken out of main.ts. A card chosen from the notes, by its title
 * or by answering one of its notes, leaves them where they are: the reader is already
 * at that discussion (T408).
 */

let shownFor: string | null = null;

/** Brings the selected card's first discussion into view, once per selection. */
export function revealThreads(notes: HTMLElement, selected: string | null): void {
  if (selected === shownFor) return;
  shownFor = selected;
  notes.querySelector(".thread.is-current")?.scrollIntoView({ block: "nearest" });
}

/** The card chosen from its discussion: already in view, the notes stay where they are. */
export function shownFromNotes(id: string): void {
  shownFor = id;
}
