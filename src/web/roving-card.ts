/**
 * The card of the board the keyboard comes back to (T562): the one Tab stops at,
 * which holds the board's single `tabindex="0"`. A field, a sheet, a bar or a list
 * the keyboard leaves gives it back there, unless what it came from still takes it.
 */

/** The card Tab stops at on the board shown, if the board has one. */
export function rovingCard(): SVGGElement | null {
  return document.querySelector<SVGGElement>('.sideco-board g.card[tabindex="0"]');
}

/** The keyboard back on `el`, if it is still drawn and takes it; else on the card Tab stops at. */
export function backTo(el?: HTMLElement | SVGElement | null): void {
  if (el?.isConnected && el !== document.body) el.focus();
  if (!el || document.activeElement !== el) rovingCard()?.focus();
}
