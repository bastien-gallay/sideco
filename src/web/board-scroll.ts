/**
 * What the board does as it scrolls (out of board-view.ts, T600): the card's
 * toolbar follows its card, and the names of rows, steps and lanes stay on
 * screen.
 */

/** What a scroll repaints, given by the board. */
export interface ScrollHooks {
  paintTools(): void;
  holdHeadings(): void;
}

export function onBoardScroll(scroll: HTMLElement, hooks: ScrollHooks): void {
  scroll.addEventListener(
    "scroll",
    () => {
      hooks.paintTools();
      hooks.holdHeadings();
    },
    { passive: true },
  );
}
