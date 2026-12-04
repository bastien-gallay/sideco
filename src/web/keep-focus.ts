/**
 * The keyboard kept through a repaint (T451): one rule for every part of the page that draws itself again.
 * Before the paint, the element holding the keyboard is named by its stable key; after it, the keyboard goes
 * back to the element of that key, its caret too. A gesture that moves the keyboard to another element, drawn
 * by a paint to come (a label renamed to another key, a link turned round), names it ahead with focusNext.
 * An element gone takes the keyboard to the fallback the part declares; never to the page. No timer: what is
 * waited for is the paint that draws it.
 */

/** What the rule needs of an element: the DOM's, or a test's stand-in. */
export interface Focusable {
  readonly isConnected: boolean;
  getAttribute(name: string): string | null;
  /** An Element that is no HTMLElement nor SVGElement takes no keyboard. */
  focus?(options?: FocusOptions): void;
}

/** What the rule needs of the part repainted. */
export interface Host<E extends Focusable> {
  contains(node: E | null): boolean;
  querySelectorAll(selectors: string): Iterable<E>;
}

/** What the rule needs of the document. */
export interface Page<E extends Focusable> {
  readonly activeElement: E | null;
  readonly body: E | null;
}

export interface Keep<E extends Focusable = Element> {
  /** Where the keyboard goes when the element that held it is gone; given that element's key, if it had one. */
  fallback?(lost: string | undefined): E | null | undefined;
  /** An element outside the part that holds the keyboard for nothing more, as a field done writing: it is nowhere. */
  idle?(el: E): boolean;
}

const KEYED = "[data-focus],[id],[name]";

/** An element's stable key: its data-focus, else its id, else its name. */
export function focusKey(el: Focusable): string | undefined {
  const name = el.getAttribute("name");
  return (
    el.getAttribute("data-focus") ?? el.getAttribute("id") ?? (name === null ? undefined : `name:${name}`)
  );
}

function find<E extends Focusable>(host: Host<E>, key: string): E | undefined {
  for (const el of host.querySelectorAll(KEYED)) if (focusKey(el) === key) return el;
  return undefined;
}

/** The key a gesture hands the keyboard to, at the paint that draws it. */
let next: string | undefined;

/** The keyboard goes to the element of `key` as soon as a paint draws it, unless it is taken elsewhere first. */
export function focusNext(key: string): void {
  next = key;
}

/** True while the rule itself gives the keyboard back: that focus is no reader's. */
let giving = false;

/** The keyboard taken elsewhere, by a click or a focus: a key named ahead no longer has it waiting. */
export function forgetNext(to?: Focusable | null): void {
  if (giving) return;
  if (!to || (next !== undefined && focusKey(to) !== next)) next = undefined;
}

/** A field's caret, kept when the field drawn again holds the same words. */
interface Caret {
  value: string;
  start: number | null;
  end: number | null;
}

const caretOf = (el: Focusable): Caret | undefined => {
  const field = el as Partial<HTMLInputElement>;
  return typeof field.value === "string" && "selectionStart" in field
    ? { value: field.value, start: field.selectionStart ?? null, end: field.selectionEnd ?? null }
    : undefined;
};

function giveBack(el: Focusable, caret: Caret | undefined): void {
  giving = true;
  try {
    el.focus?.({ preventScroll: true });
  } finally {
    giving = false;
  }
  const field = el as Partial<HTMLInputElement>;
  if (caret && field.value === caret.value && caret.start !== null)
    field.setSelectionRange?.(caret.start, caret.end ?? caret.start);
}

/** The element of the part holding the keyboard, named by its key and its caret before the paint. */
interface Held<E> {
  el: E;
  key: string | undefined;
  caret: Caret | undefined;
}

function heldIn<E extends Focusable>(host: Host<E>, page: Page<E>): Held<E> | undefined {
  const el = page.activeElement;
  return el && el !== page.body && host.contains(el)
    ? { el, key: focusKey(el), caret: caretOf(el) }
    : undefined;
}

/** Drawn still, the element of the key held keeps the keyboard, the same element put back included. */
function keptAgain<E extends Focusable>(host: Host<E>, held: Held<E>, now: E | null): boolean {
  const again = held.el.isConnected ? held.el : held.key === undefined ? undefined : find(host, held.key);
  if (!again) return false;
  // Back on the key named ahead: it waits no more.
  if (held.key === next) next = undefined;
  if (now !== again) giveBack(again, held.caret);
  return true;
}

/** Runs `paint` on `host`, and gives the keyboard back as the rule says: the rule on any page, a test's included. */
export function keepingFocusOn<E extends Focusable>(
  host: Host<E>,
  paint: () => void,
  keep: Keep<E>,
  page: Page<E>,
): void {
  const held = heldIn(host, page);
  paint();
  const now = page.activeElement;
  if (now !== null && now !== page.body && now !== held?.el && !keep.idle?.(now)) return;
  if (held && keptAgain(host, held, now)) return;
  // Gone, it hands the keyboard to the key a gesture named ahead, once drawn; else to the part's fallback.
  const ahead = next === undefined ? undefined : find(host, next);
  if (ahead) next = undefined;
  const to = ahead ?? (held && keep.fallback?.(held.key));
  if (to) giveBack(to, undefined);
}

/** Runs `paint` on a part of the page, and gives the keyboard back as the rule says. */
export function keepingFocus(host: Element, paint: () => void, keep: Keep<Element> = {}): void {
  keepingFocusOn<Element>(host, paint, keep, document);
}

// A press or a focus elsewhere is the reader moving on: no paint gives the keyboard to a key named before it.
if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", () => forgetNext(), true);
  document.addEventListener("focusin", (event) => forgetNext(event.target as Element | null), true);
}
