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
import { DEFAULT_LANE, laneKind } from "../domain/story-lanes.ts";
import type { Board } from "../domain/workspace.ts";
import { MESSAGES } from "./messages.ts";
import { addOffers, type Offer } from "./view.ts";

const OFFER_H = 22;
/** Between the "+" and the foot of an open lane. */
const FOOT_GAP = 4;
/** Where the "×" stands: at the right of the margin, before the first step. */
const CROSS_X = 100;
const button = { fill: "#FFFFFF", ink: "#1F2328", h: OFFER_H } as const;
/** Where a lane's "+" stands: inside its foot, in the margin (T609). */
function plusAt(band: Band): { x: number; y: number } {
  const y = band.head ? band.y + band.h - OFFER_H - FOOT_GAP : band.y + band.h - OFFER_H / 2;
  return { x: 12, y };
}

/** The band of the lane pointed at in the margin: its own, or the stories' row of a map of one lane. */
const marginBand = (board: Board, lane: string, bands: readonly Band[]): Band | undefined =>
  lane === ""
    ? bands.find((b) => b.kind === "row" && b.id === laneKind(board))
    : bands.find((b) => b.kind === "slice" && b.id === lane);

/** What the margin of a story map offers on the name of an open lane: "+" under it, "×" if it is empty. */
function storyLaneOffers(board: Board, target: Target, bands: readonly Band[], locale: Locale): Offer[] {
  if (target.kind !== "lane-name") return [];
  const band = marginBand(board, target.lane, bands);
  // Folded, its name fills its strip: no room for a button clear of it. It is opened first, or the keys add and remove (T620).
  if (!band || band.folded) return [];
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
