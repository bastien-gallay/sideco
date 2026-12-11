/** Where a card added on the board goes, by what the pointer is on: a cell of a column, or the end of a lane. */
import type { Target } from "../domain/layout/index.ts";
import { DEFAULT_LANE } from "../domain/story-lanes.ts";
import type { AddPlace } from "./view.ts";

/**
 * The card added on `target`: the kind of its cell, else `type`; none where no card can go. On a story map, a cell
 * of a version gives the story that version, and the card it stands before there (T677); To sort is no version, as
 * the command line has it.
 */
export function placeOn(target: Target, type: string | undefined): AddPlace | undefined {
  if (target.kind === "cell") {
    const { col, lane, before } = target;
    return {
      type: target.type,
      col,
      ...(lane !== undefined && lane !== DEFAULT_LANE && { lane }),
      ...(before !== undefined && { before }),
    };
  }
  // Between two cards of a lane, before the card below, as the "+" there does (T700).
  if (target.kind === "slot" && type)
    return { type, lane: target.lane, ...(target.before !== undefined && { before: target.before }) };
  return undefined;
}
