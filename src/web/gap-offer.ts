/**
 * The "+" between two cards (S53, S529, T700, D86): over the gap between two cards of a stack, a kanban's lane
 * or a cell of a timeline, one "+" adds a card of the kind of the card above, before the card below. Shown only
 * while the pointer is in that gap; never in a group folded under its story, never on a diagram or a grid.
 */
import { findFormat, findType } from "../domain/formats.ts";
import { DEFAULT_LOCALE, type Locale } from "../domain/i18n.ts";
import { laneStack } from "../domain/layout/folded.ts";
import type { Scene, Target } from "../domain/layout/index.ts";
import { type Board, findElement } from "../domain/workspace.ts";
import { MESSAGES } from "./messages.ts";
import { NEUTRAL, neighbour, type Offer } from "./view.ts";

/** The "+" is a square this wide, across the gap and the edges of the two cards. */
export const GAP_SIDE = 20;
/** How far past the gap, onto a card's edge, the pointer still asks for it. */
const REACH = 4;
/** Two cards further apart than this are not one after the other in a stack: two bands of a story map. */
const MOST_GAP = 16;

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
  // The card above in the same column, as Alt + ↑ reaches it; right over it, not past a band of a story map.
  const upId = below && neighbour(scene.cards, below.id, "up");
  const above = upId ? scene.cards.find((c) => c.id === upId) : undefined;
  if (!below || !above || above.cut || below.cut || inGroup(board, target, below.id)) return undefined;
  const top = above.y + above.h;
  if (below.y - top < 0 || below.y - top > MOST_GAP) return undefined;
  if (at.y < top - REACH || at.y > below.y + REACH || at.x < below.x || at.x > below.x + below.w)
    return undefined;
  const type = findType(format, findElement(board, above.id)?.type ?? "");
  // In a timeline, the card above is of the cell's row: a step over the first story of its cell is two rows.
  if (!type || (target.kind === "cell" && type.id !== target.type)) return undefined;
  return {
    type: type.id,
    before: below.id,
    gap: true,
    label: MESSAGES[locale].add(type.label[locale]),
    text: "+",
    // Neutral, as the "+" between two columns: in the colour of the kind, it would melt into the two cards.
    ...NEUTRAL,
    x: below.x + below.w / 2 - GAP_SIDE / 2,
    y: (top + below.y) / 2 - GAP_SIDE / 2,
    w: GAP_SIDE,
    h: GAP_SIDE,
  };
}
