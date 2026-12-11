/**
 * The "+" between two cards (S53, S529, T700, D86): over the gap between two cards of a stack, a kanban's lane
 * or a cell of a timeline, one "+" adds a card of the kind of the card above, before the card below. Shown only
 * while the pointer is in that gap; never in a group folded under its story, never on a diagram or a grid.
 */
import { findFormat, findType } from "../domain/formats.ts";
import { DEFAULT_LOCALE, type Locale } from "../domain/i18n.ts";
import { laneStack } from "../domain/layout/folded.ts";
import type { Card, Scene, Target } from "../domain/layout/index.ts";
import type { Board } from "../domain/workspace.ts";
import { MESSAGES } from "./messages.ts";
import type { Offer } from "./view.ts";

/** The "+" is a square this wide, across the gap and the edges of the two cards. */
const SIDE = 20;
/** How far past the gap, onto a card's edge, the pointer still asks for it. */
const REACH = 4;
/** Two cards further apart than this are not one after the other in a stack. */
const MOST_GAP = 24;

/** Whether `above` stands right over `below` in the same stack: across it, its foot just over its head. */
function over(above: Card, below: Card): boolean {
  const gap = below.y - (above.y + above.h);
  return gap >= 0 && gap <= MOST_GAP && above.x < below.x + below.w && below.x < above.x + above.w;
}

/** In a kanban viewed folded, a card under its story, or the story over its first task: one group, not two. */
function inGroup(board: Board, target: Target, below: string): boolean {
  if (board.view !== "folded" || target.kind !== "slot") return false;
  return laneStack(board, target.lane).find((s) => s.e.id === below)?.under === true;
}

/** The "+" offered over the gap at `at`, where `target` (locate's) says the card below is; none elsewhere. */
export function gapOffer(
  board: Board,
  scene: Scene,
  target: Target,
  at: { x: number; y: number },
  locale: Locale = DEFAULT_LOCALE,
): Offer | undefined {
  const format = findFormat(board.format);
  if (!format || format.grid || (target.kind !== "slot" && target.kind !== "cell") || !target.before)
    return undefined;
  const below = scene.cards.find((c) => c.id === target.before);
  const above = below && scene.cards.filter((c) => c !== below && over(c, below)).at(-1);
  if (!below || !above || above.cut || below.cut || inGroup(board, target, below.id)) return undefined;
  const top = above.y + above.h;
  if (at.y < top - REACH || at.y > below.y + REACH || at.x < below.x || at.x > below.x + below.w)
    return undefined;
  const type = findType(format, board.elements.find((e) => e.id === above.id)?.type ?? "");
  if (!type) return undefined;
  return {
    type: type.id,
    before: below.id,
    gap: true,
    label: MESSAGES[locale].add(type.label[locale]),
    text: "+",
    // Neutral, as the "+" between two columns: in the colour of the kind, it would melt into the two cards.
    fill: "#FFFFFF",
    ink: "#1F2328",
    x: below.x + below.w / 2 - SIDE / 2,
    y: (top + below.y) / 2 - SIDE / 2,
    w: SIDE,
    h: SIDE,
  };
}
