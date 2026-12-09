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
 * needed, its start kept in sight when it is longer than the room; or to its middle, when `centred`.
 */
export function shiftToSee(start: number, end: number, low: number, high: number, centred = false): number {
  if (centred) return (start + end - low - high) / 2;
  // Already across the whole room: it stays where the reader has it.
  if (start <= low && end >= high) return 0;
  if (start < low) return start - low;
  if (end > high) return Math.min(end - high, start - low);
  return 0;
}

/**
 * A scroll-padding in pixels: a `calc()` with a percentage, as the card sheet's (T543), comes back unresolved from
 * getComputedStyle, so it is measured, as the width of a hidden box in the scroller.
 */
function px(scroller: HTMLElement, value: string): number {
  if (/^-?[\d.]+px$/.test(value)) return Number.parseFloat(value);
  if (value === "auto" || value === "") return 0;
  const probe = document.createElement("div");
  probe.style.cssText = `position: absolute; visibility: hidden; height: 0; width: ${value}`;
  scroller.append(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  return width;
}

/**
 * A card of the board brought whole into sight, or to the middle when `centred`: one place for every gesture that
 * shows a card. Its scroller is scrolled by hand, its scroll-padding kept as the margin from the edge the card came
 * by (T373): Firefox's scrollIntoView left an SVG card short, under the right panel (T619).
 */
export function bringInSight(el: Element | null | undefined, centred = false): void {
  if (!el) return;
  const scroller = el.closest<HTMLElement>(".canvas-scroll");
  if (!scroller) {
    const at = centred ? "center" : "nearest";
    el.scrollIntoView({ block: at, inline: at });
    return;
  }
  // The scroller itself in sight first, should the page around it scroll, as scrollIntoView would have it.
  scroller.scrollIntoView({ block: "nearest", inline: "nearest" });
  const card = el.getBoundingClientRect();
  const frame = scroller.getBoundingClientRect();
  const padding = getComputedStyle(scroller);
  // Along one axis: the scroller's room, from its inner edge, less its padding at both ends.
  const along = (
    start: number,
    end: number,
    edge: number,
    room: number,
    before: string,
    after: string,
  ): number =>
    shiftToSee(start, end, edge + px(scroller, before), edge + room - px(scroller, after), centred);
  const left = frame.left + scroller.clientLeft;
  const top = frame.top + scroller.clientTop;
  scroller.scrollBy({
    left: along(
      card.left,
      card.right,
      left,
      scroller.clientWidth,
      padding.scrollPaddingLeft,
      padding.scrollPaddingRight,
    ),
    top: along(
      card.top,
      card.bottom,
      top,
      scroller.clientHeight,
      padding.scrollPaddingTop,
      padding.scrollPaddingBottom,
    ),
  });
}
