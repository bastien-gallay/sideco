/**
 * The words and the mark of a board's card (S13), pure: a board says the card it details, at its head; the
 * card says the board it opens, in its panel, and wears a mark that opens it.
 */
import type { Locale } from "../domain/i18n.ts";
import type { BoardId } from "../domain/ids.ts";
import { boardLink } from "../domain/links.ts";
import type { Origin } from "../domain/origin.ts";
import { esc } from "../domain/render/svg.ts";

const WORDS = {
  en: {
    up: (o: Origin) => (o.board ? `↑ ${o.label ?? o.card}` : `↑ ${o.card}, removed`),
    upTitle: (o: Origin) =>
      o.board
        ? `This board details ${o.card} “${o.label ?? ""}”, on ${o.board}: open it`
        : `This board details ${o.card}, removed from its board`,
    opens: (title: string) => `Detailed in “${title}”`,
    mark: (title: string) => `Opens the board “${title}”`,
  },
  fr: {
    up: (o: Origin) => (o.board ? `↑ ${o.label ?? o.card}` : `↑ ${o.card}, retirée`),
    upTitle: (o: Origin) =>
      o.board
        ? `Ce tableau détaille ${o.card} « ${o.label ?? ""} », sur ${o.board} : l'ouvrir`
        : `Ce tableau détaille ${o.card}, retirée de son tableau`,
    opens: (title: string) => `Détaillée dans « ${title} »`,
    mark: (title: string) => `Ouvre le tableau « ${title} »`,
  },
} satisfies Record<Locale, unknown>;

/** What the head of a board says of the card it details, and its tooltip. */
export const originSaid = (o: Origin, locale: Locale): { text: string; title: string } => ({
  text: WORDS[locale].up(o),
  title: WORDS[locale].upTitle(o),
});

/** What a card's panel says of the board it opens. */
export const opensSaid = (title: string, locale: Locale): string => WORDS[locale].opens(title);

/** The mark of a card that opens a board: ↘ on its foot's right corner, a link to the board, with its words. */
export function opensMark(
  card: { w: number; h: number },
  board: { id: string; title: string },
  locale: Locale,
): string {
  const said = esc(WORDS[locale].mark(board.title));
  return `<a class="card-opens" href="${esc(boardLink(board.id as BoardId))}" data-board="${esc(board.id)}" tabindex="-1" aria-label="${said}"><title>${said}</title><rect x="${card.w - 24}" y="${card.h - 22}" width="22" height="20" fill="transparent"/><text x="${card.w - 13}" y="${card.h - 7}">↘</text></a>`;
}
