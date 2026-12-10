/**
 * A link as the page drew it (`g.conn`, its ends in `data-src` and `data-dst`),
 * found by its ends: what names it, pulls its ends or puts a step on it starts there.
 */

/** A link as drawn under `root`, found by its ends. */
export const connOf = (root: Element, link: { src: string; dst: string }): SVGGElement | undefined =>
  [...root.querySelectorAll<SVGGElement>("g.conn")].find(
    (g) => g.dataset.src === link.src && g.dataset.dst === link.dst,
  );
