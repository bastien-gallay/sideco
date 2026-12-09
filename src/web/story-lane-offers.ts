/**
 * What the margin of a story map offers under the pointer (T363), as a kanban's headings
 * do (view.ts): a "+" on the edge under a lane's band, which adds a lane there, and a "×"
 * beside the name of an empty lane. "To sort" stays last: nothing is added under it. A
 * map of one lane offers its second under its stories' row. They are a kanban's offers,
 * "lane" and "remove-lane", taken as those are (lane-names.ts).
 */
import { lanesOf } from "../domain/formats.ts";
import type { Locale } from "../domain/i18n.ts";
import type { Band, Seen, Target } from "../domain/layout/index.ts";
import { sliceName } from "../domain/render/svg.ts";
import { DEFAULT_LANE, laneKind } from "../domain/story-lanes.ts";
import type { Board } from "../domain/workspace.ts";
import { MESSAGES } from "./messages.ts";
import { textLength } from "./text-length.ts";
import { addOffers, type Offer } from "./view.ts";

const OFFER_H = 22;
/** Between the "+" and the foot of an open lane. */
const FOOT_GAP = 4;
/** Where the "×" stands: at the right of the margin, before the first step. */
const CROSS_X = 100;
const button = { fill: "#FFFFFF", ink: "#1F2328", h: OFFER_H } as const;
/** A lane's name, bold at 12 px, ends no further than this many px a character: a folded lane's "+" stands after it. */
const NAME_CHAR_W = 7.2;
/** Between a folded lane's name and its "+". */
const NAME_GAP = 8;

/** Where a lane's "+" stands: open, inside its foot, in the margin (T609); folded, on its strip, after its name (T620). */
function plusAt(band: Band): { x: number; y: number } {
  if (!band.folded) {
    const y = band.head ? band.y + band.h - OFFER_H - FOOT_GAP : band.y + band.h - OFFER_H / 2;
    return { x: 12, y };
  }
  return { x: Math.ceil(nameEnd(band) + NAME_GAP), y: band.y + (band.h - OFFER_H) / 2 };
}

/** Where a lane's name ends: measured on the page, as its font draws it; out of a page, at most so far. */
function nameEnd(band: Band): number {
  const name = sliceName(band);
  const drawn =
    typeof document === "undefined"
      ? null
      : document.querySelector<SVGTextElement>(`text.slice-label[data-lane="${CSS.escape(band.id)}"]`);
  const length = drawn ? textLength(drawn) : 0;
  return name.x + (length > 0 ? length : name.text.length * NAME_CHAR_W);
}

/** The band of the lane pointed at in the margin: its own, or the stories' row of a map of one lane. */
const marginBand = (board: Board, lane: string, bands: readonly Band[]): Band | undefined =>
  lane === ""
    ? bands.find((b) => b.kind === "row" && b.id === laneKind(board))
    : bands.find((b) => b.kind === "slice" && b.id === lane);

/** What the margin of a story map offers on the name of a lane: "+" under it, "×" if it is empty. */
function storyLaneOffers(board: Board, target: Target, bands: readonly Band[], locale: Locale): Offer[] {
  if (target.kind !== "lane-name") return [];
  const band = marginBand(board, target.lane, bands);
  if (!band) return [];
  const words = MESSAGES[locale];
  const offers: Offer[] = [];
  if (target.lane !== DEFAULT_LANE) {
    const order = lanesOf(board);
    const before = target.lane === "" ? undefined : order[order.indexOf(target.lane) + 1];
    offers.push({
      ...button,
      type: "lane",
      ...(before ? { before } : {}),
      label: words.addStoryLane,
      text: "+",
      ...plusAt(band),
      w: 28,
    });
  }
  if (target.lane !== "" && band.count === 0) {
    const y = band.y + (band.h - OFFER_H) / 2;
    const label = words.removeStoryLane(band.label);
    offers.push({
      ...button,
      type: "remove-lane",
      lane: target.lane,
      label,
      text: "×",
      x: CROSS_X,
      y,
      w: 24,
    });
  }
  return offers;
}

/** What the board offers under the pointer: the cards, lanes and steps of view.ts, and a story map's lanes. */
export const offersAt = (
  board: Board,
  target: Target,
  locale: Locale,
  seen: Seen | undefined,
  bands: readonly Band[],
): Offer[] => [...addOffers(board, target, locale, seen), ...storyLaneOffers(board, target, bands, locale)];
