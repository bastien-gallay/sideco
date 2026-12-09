/**
 * What the board does as it scrolls (out of board-view.ts, T600): the card's
 * toolbar follows its card, and the names of rows, steps and lanes stay on
 * screen. Where it is scrolled is read here, as it scrolls, where the board is
 * laid out already: read while painting, it would lay the whole board out
 * again first, some 40 ms a paint on a long backlog.
 */

/** What a scroll repaints, given by the board. */
export interface ScrollHooks {
  paintTools(): void;
  holdHeadings(): void;
}

/** Where the board is scrolled, in pixels. */
export interface Scrolled {
  left: number;
  top: number;
}

/** Where each board's scroll was last scrolled to, kept by its scroll event. */
const scrolled = new WeakMap<HTMLElement, Scrolled>();

/** Where the board is scrolled: as kept, else read once, before anything is drawn on it. */
export function scrolledOf(scroll: HTMLElement): Scrolled {
  const at = scrolled.get(scroll) ?? { left: scroll.scrollLeft, top: scroll.scrollTop };
  scrolled.set(scroll, at);
  return at;
}

export function onBoardScroll(scroll: HTMLElement, hooks: ScrollHooks): void {
  scroll.addEventListener(
    "scroll",
    () => {
      scrolled.set(scroll, { left: scroll.scrollLeft, top: scroll.scrollTop });
      hooks.paintTools();
      hooks.holdHeadings();
    },
    { passive: true },
  );
}
