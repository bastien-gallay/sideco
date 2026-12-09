/** The few DOM helpers the page needs; no framework. */

import { type Keep, keepingFocus } from "./keep-focus.ts";

export type Child = Node | string | false | null | undefined;
export type Props = Record<string, string | number | boolean | EventListener | undefined>;

/** Creates an element. `on*` props are listeners, `class` and the rest are attributes. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (typeof value === "function") el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (value === true) el.setAttribute(key, "");
    else el.setAttribute(key, String(value));
  }
  for (const child of children) if (child) el.append(child);
  return el;
}

const SVG_NS = "http://www.w3.org/2000/svg";

export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  return el;
}

/** Re-renders a region only when what it shows changed, so focus and scroll survive unrelated updates. */
export function region<T>(
  host: HTMLElement,
  render: (model: T) => Child[],
  keep?: Keep<Element>,
): (model: T) => void {
  let last: string | undefined;
  return (model) => {
    const signature = JSON.stringify(model);
    if (signature === last) return;
    last = signature;
    // The keyboard the paint takes away comes back to the element of the same key (T451).
    keepingFocus(
      host,
      () => host.replaceChildren(...render(model).filter((c): c is Node | string => Boolean(c))),
      keep,
    );
  };
}

/** One formatter for every time shown: made anew at each call, it cost some 30 ms a paint over the history (T596). */
const HOUR_MINUTE = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

export function clock(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : HOUR_MINUTE.format(date);
}

/** A step of a list that is its one stop of Tab: the one shown, the others reached by the arrows (IX11). */
export const stepShown = (shown: boolean): Props => ({
  "aria-current": shown ? "step" : undefined,
  tabindex: shown ? 0 : -1,
});
