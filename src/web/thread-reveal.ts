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

/** A card pointed on the board, or none. */
type Point = (card: string | undefined) => void;

/** The discussion the pointer or the keyboard is on, as the list draws it: open or closed, by its id. */
let pointedBy: string | undefined;

/** What a discussion does with its card while the reader is on it: points it, and lets it go on leaving. */
export function pointing(point: Point, thread: string, resolved: boolean, card: string | undefined) {
  const on = () => {
    // Closed, a discussion is drawn apart: the open one gone, it is not the one pointed.
    pointedBy = `[data-${resolved ? "resolved" : "thread"}="${CSS.escape(thread)}"]`;
    point(card);
  };
  const off = () => {
    pointedBy = undefined;
    point(undefined);
  };
  return { onmouseenter: on, onmouseleave: off, onfocusin: on, onfocusout: off };
}

/**
 * A discussion closed, or gone, from under a resting pointer sends no leave: its card is let go
 * once the notes are painted without it (T424). One painted again under the pointer stays pointed.
 */
export function letGoGone(notes: HTMLElement, point: Point): void {
  if (pointedBy === undefined || notes.querySelector(pointedBy)) return;
  pointedBy = undefined;
  point(undefined);
}
