/**
 * What to do while a link is drawn from a card (T265): L, or Link in the
 * card's bar, turned the pointer into a cross and said nothing. The board now
 * says what comes next, over its foot, and tells a screen reader once: the
 * keys that end the gesture, and the click (T279). Its words live here, in
 * each language, as messages.ts is at its ceiling. The link made by choosing
 * the other card is said as the handle says its own. A link chosen or a wire released is laid from here
 * too: on a sequence, between two participants, as a message born named (T599).
 */

import { findFormat } from "../domain/formats.ts";
import type { Locale } from "../domain/i18n.ts";
import { drawnMessageName } from "../domain/sequence-link.ts";
import { type Board, findElement } from "../domain/workspace.ts";
import { h } from "./dom.ts";
// Keys of the board held outside board-view.ts, at its ceiling (T339): G and a digit to a column, O follows the
// links of a card, R answers its note.
import "./column-keys.ts";
import "./link-follow.ts";
import "./note-keys.ts";
import "./thread-keys.ts";
import { locale, t } from "./locale.ts";
import { changed, send, state } from "./store.ts";

const WORDS: Record<Locale, string> = {
  en: "Arrows to the other card, then Space · or click it · Esc cancels",
  fr: "Flèches jusqu'à l'autre carte, puis Espace · ou un clic dessus · Échap annule",
};

/**
 * The hint lies in the board's frame, shown by the board's own `is-linking`:
 * it comes and goes with the mode, whatever began or ended it.
 */
export function mountLinkHint(canvas: HTMLElement, speak: (words: string) => void): void {
  canvas.append(h("p", { class: "linking-hint", "aria-hidden": "true" }, WORDS[locale]));
  let linking = false;
  new MutationObserver(() => {
    const now = canvas.classList.contains("is-linking");
    if (now && !linking) speak(WORDS[locale]);
    linking = now;
  }).observe(canvas, { attributes: true, attributeFilter: ["class"] });
}

/** What is said of a link asked for where it is already. */
const THERE: Record<Locale, (link: string) => string> = {
  en: (link) => `${link} is there already`,
  fr: (link) => `${link} existe déjà`,
};

/**
 * A link is drawn from the card: the card takes the keyboard, so that the arrows go on from it. Asked for from
 * its toolbar, the button pressed is put away with the bar, and the keyboard would fall to the page.
 */
export function linkFrom(id: string, card: SVGGElement | undefined): void {
  state.linking = id;
  if (document.activeElement !== card) card?.focus({ preventScroll: true });
  changed();
}

/**
 * Links the card a link is drawn from, `state.linking`, read before it is let go, to `dst`, chosen meanwhile, and says so once it is saved. A link that is
 * there already is left as it is, its name with it, and said to be there.
 */
export function linkChosen(
  board: Board,
  dst: string,
  say: (words: string) => void,
  named: (id: string) => void,
): void {
  const src = state.linking;
  if (!src) return;
  const link = t.linkBetween(src, dst);
  if (board.edges.some((e) => e.src === src && e.dst === dst)) return void say(THERE[locale](link));
  void laid(board, src, dst, named).then((saved) => {
    if (saved) say(t.wired(link, false));
  });
}

/**
 * Lays a link asked for in the page; whether it was saved. On a sequence, a link between two participants is a
 * message (T584), born named with its kind's word: `named` is told its card, to write its name (T599, N779).
 */
async function laid(board: Board, src: string, dst: string, named: (id: string) => void): Promise<boolean> {
  const format = findFormat(board.format);
  // An end gone meanwhile: the server says why it refuses the link.
  const known = findElement(board, src) && findElement(board, dst);
  const label = format && known && drawnMessageName(board, format, { src, dst }, locale);
  const minted = await send({ kind: "link", board: board.id, src, dst, ...(label ? { label } : {}) });
  const message = label ? minted?.[0] : undefined;
  if (message) {
    // The message is chosen, as a card added is, and painted: drawn already, it is named at once.
    state.selected = message;
    named(message);
    changed();
  }
  return minted !== undefined;
}

/** A wire released on a card (S326): the link laid, or cut; whether it was saved. */
export async function wireReleased(
  board: Board,
  src: string,
  dst: string,
  cut: boolean,
  named: (id: string) => void,
): Promise<boolean> {
  if (!cut) return laid(board, src, dst, named);
  return (await send({ kind: "unlink", board: board.id, src, dst })) !== undefined;
}
