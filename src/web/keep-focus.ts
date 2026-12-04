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

export interface Keep<E extends Focusable = Focusable> {
  /** Where the keyboard goes when the element that held it is gone; given that element's key, if it had one. */
  fallback?(lost: string | undefined): E | null | undefined;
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

/** The keyboard taken elsewhere, by a click or a focus: a key named ahead no longer has it waiting. */
export function forgetNext(to?: Focusable | null): void {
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
  el.focus?.({ preventScroll: true });
  const field = el as Partial<HTMLInputElement>;
  if (caret && field.value === caret.value && caret.start !== null)
    field.setSelectionRange?.(caret.start, caret.end ?? caret.start);
}

/** Runs `paint` on `host`, and gives the keyboard back as the rule says. */
export function keepingFocus<E extends Focusable = Element>(
  host: Host<E>,
  paint: () => void,
  keep: Keep<E> = {},
  page: Page<E> = document as unknown as Page<E>,
): void {
  const active = page.activeElement;
  const held = active && active !== page.body && host.contains(active) ? active : undefined;
  const key = held && focusKey(held);
  const caret = held && caretOf(held);
  paint();
  const now = page.activeElement;
  const lost = now === null || now === page.body;
  // A key named ahead takes the keyboard from the page, or from the element it leaves.
  const ahead = next !== undefined && (lost || now === held) ? find(host, next) : undefined;
  if (ahead) {
    next = undefined;
    giveBack(ahead, undefined);
    return;
  }
  if (!held || held.isConnected || !lost) return;
  const again = key === undefined ? undefined : find(host, key);
  if (again) giveBack(again, caret);
  else keep.fallback?.(key)?.focus?.({ preventScroll: true });
}

// A press or a focus elsewhere is the reader moving on: no paint gives the keyboard to a key named before it.
if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", () => forgetNext(), true);
  document.addEventListener("focusin", (event) => forgetNext(event.target as Element | null), true);
}
