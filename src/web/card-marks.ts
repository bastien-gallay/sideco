/**
 * What the page draws on a card beyond what svg.ts draws for every export:
 * the ring of a card focused or chosen, and the marks of what Claude changed.
 */
import { esc } from "../domain/render/svg.ts";
import { t } from "./locale.ts";

/** How far outside its card the ring of a focused or selected card is drawn: off the sticky's colour, always. */
export const RING = 5;

/**
 * The ring of a focused or selected card, drawn around it rather than on it: it reads on every sticky. Beside it, the
 * halo a card a session changed lights as it arrives, then puts out (T614): its opacity alone moves.
 */
export const ringMarkup = (card: { w: number; h: number }): string => {
  const box = `x="${-RING}" y="${-RING}" width="${card.w + 2 * RING}" height="${card.h + 2 * RING}" rx="${RING + 2}"`;
  return `<rect class="card-halo" ${box}/><rect class="card-ring" ${box}/>`;
};

/**
 * The mark of a card that carries a change Claude has not read: a dot on the
 * corner the note count leaves free, with its words for a pointer resting on it.
 */
export const unreadMark = (): string =>
  `<g class="card-unread"><title>${esc(t.unread)}</title><circle cx="2" cy="2" r="5"/></g>`;

/**
 * The mark of a card Claude changed while the reader was away: a triangle on
 * the bottom corner nothing else takes, a shape of its own beside the dot.
 */
export const changedMark = (height: number): string =>
  `<g class="card-changed" transform="translate(0 ${height})"><title>${esc(t.changedSinceVisit)}</title><path d="M0 -8 L8 5 L-8 5 Z"/></g>`;

/** The marks a card wears that lead elsewhere when pressed: its detail (≡), its notes. */
export const MARKS = ".card-detail, .card-detail-hit, .card-notes";

/**
 * The ≡ a card wears with a detail leads to it, its note count to its discussions; the rest of the card was
 * handled as it was pressed.
 */
export function followMark(
  target: Element | null,
  to: { showDetail: (id: string) => void; showNotes: (id: string) => void },
): void {
  const id = target?.closest<SVGGElement>("g.card")?.dataset.id;
  if (!id) return;
  if (target?.closest(".card-detail, .card-detail-hit")) to.showDetail(id);
  if (target?.closest(".card-notes")) to.showNotes(id);
}
