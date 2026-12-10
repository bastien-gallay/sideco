/** Where a card added on the board goes, by what the pointer is on: a cell of a column, or the end of a lane. */
import type { Target } from "../domain/layout/index.ts";
import type { AddPlace } from "./view.ts";

/** The card added on `target`: the kind of its cell, else `type`; none where no card can go. */
export function placeOn(target: Target, type: string | undefined): AddPlace | undefined {
  if (target.kind === "cell") return { type: target.type, col: target.col };
  if (target.kind === "slot" && type) return { type, lane: target.lane };
  return undefined;
}
