/**
 * A link with or without a direction, from the page (T332): one button, pressed
 * while the link is a plain relation, turns it one way or the other, its name
 * kept, in one gesture that one Undo takes back. It serves the bar of a link
 * picked on the board and the Links section of the Detail tab. Its words live
 * here, in each language, as messages.ts is at its ceiling.
 */
import type { Locale } from "../domain/i18n.ts";
import { h } from "./dom.ts";
import { locale } from "./locale.ts";
import { currentBoard, send } from "./store.ts";

const WORDS: Record<Locale, { undirected: string; between: (src: string, dst: string) => string }> = {
  en: { undirected: "No direction", between: (src, dst) => `Link ${src} — ${dst}` },
  fr: { undirected: "Sans direction", between: (src, dst) => `Lien ${src} — ${dst}` },
};

type Ends = { src: string; dst: string };

/** The link of the board between these ends, as it stands. */
const edgeOf = (link: Ends) => currentBoard()?.edges.find((e) => e.src === link.src && e.dst === link.dst);

/** Whether the link is a plain relation, drawn with no arrow. */
export const undirected = (link: Ends): boolean => edgeOf(link)?.undirected === true;

/** The bar's words for a link without a direction: a dash between its ends, not an arrow. */
export const undirectedBetween = (link: Ends): string => WORDS[locale].between(link.src, link.dst);

/** The button that turns `link` into a plain relation, or gives it its arrow back. `done` is told once it is asked. */
export function kindButton(link: Ends, attrs: Record<string, string>, done: () => void): HTMLButtonElement {
  const pressed = undirected(link);
  const onclick = (): void => {
    const board = currentBoard();
    const edge = edgeOf(link);
    if (!board || !edge) return;
    done();
    void send({
      kind: "link",
      board: board.id,
      src: link.src,
      dst: link.dst,
      label: edge.label,
      undirected: !pressed,
    });
  };
  return h(
    "button",
    { type: "button", ...attrs, "aria-pressed": String(pressed), onclick },
    WORDS[locale].undirected,
  );
}
