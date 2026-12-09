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
  zoom(): number;
}

/** Where the board is scrolled, in pixels. */
export interface Scrolled {
  left: number;
  top: number;
}

/** Where each board's scroll was last scrolled to, and at what zoom, kept by its scroll event. */
const scrolled = new WeakMap<HTMLElement, Scrolled & { zoom: number }>();

/**
 * Where the board is scrolled: as its scroll event kept it, at this zoom. Zoomed since, or never listened to, it is
 * read on the board itself: the browser may move the scroll for the new size without saying so yet.
 */
export function scrolledOf(scroll: HTMLElement, zoom: number): Scrolled {
  const kept = scrolled.get(scroll);
  return kept?.zoom === zoom ? kept : { left: scroll.scrollLeft, top: scroll.scrollTop };
}

export function onBoardScroll(scroll: HTMLElement, hooks: ScrollHooks): void {
  const keep = () =>
    scrolled.set(scroll, { left: scroll.scrollLeft, top: scroll.scrollTop, zoom: hooks.zoom() });
  keep();
  scroll.addEventListener(
    "scroll",
    () => {
      keep();
      hooks.paintTools();
      hooks.holdHeadings();
    },
    { passive: true },
  );
}

/**
 * How far to scroll for a span, from `start` to `end`, to show whole between `low` and `high`: as little as
 * needed, its start kept in sight when it is longer than the room.
 */
export function shiftToSee(start: number, end: number, low: number, high: number): number {
  if (start < low) return start - low;
  if (end > high) return Math.min(end - high, start - low);
  return 0;
}

/**
 * A card of the board brought whole into sight: one place for every gesture that shows a card. Its scroller is
 * scrolled by hand, its scroll-padding kept as the margin from the edge the card came by (T373): Firefox's
 * scrollIntoView left an SVG card short, under the right panel (T619).
 */
export function bringInSight(el: Element | null | undefined): void {
  const scroller = el?.closest<HTMLElement>(".canvas-scroll");
  if (!el || !scroller) {
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
    return;
  }
  const card = el.getBoundingClientRect();
  const frame = scroller.getBoundingClientRect();
  const padding = getComputedStyle(scroller);
  const px = (value: string): number => Number.parseFloat(value) || 0;
  const left = frame.left + scroller.clientLeft;
  const top = frame.top + scroller.clientTop;
  scroller.scrollBy({
    left: shiftToSee(
      card.left,
      card.right,
      left + px(padding.scrollPaddingLeft),
      left + scroller.clientWidth - px(padding.scrollPaddingRight),
    ),
    top: shiftToSee(
      card.top,
      card.bottom,
      top + px(padding.scrollPaddingTop),
      top + scroller.clientHeight - px(padding.scrollPaddingBottom),
    ),
  });
}
