/**
 * A version of a story map carried by its name (S501, T679): it lands before the version whose top half the pointer
 * is over. To sort stays last, as `lane move` keeps it (T664): under it is just above it, and it is not carried.
 */
import { DEFAULT_LANE } from "../story-lanes.ts";
import type { Band } from "./scene.ts";

/**
 * The version it goes before and the line that shows it; no version where it goes last, To sort being elsewhere or
 * gone; none where it stands already or cannot go.
 */
export function sliceDrop(
  bands: readonly Band[],
  y: number,
  moving: string,
): { before?: string; y: number } | undefined {
  const slices = bands.filter((b) => b.kind === "slice");
  if (moving === DEFAULT_LANE || !slices.some((b) => b.id === moving)) return undefined;
  const others = slices.filter((b) => b.id !== moving);
  const last = slices.at(-1);
  // Under every version is To sort's own place where it is last: the lanes keep it so (laneAnchor, story-lanes.ts).
  const next = others.find((b) => y < b.y + b.h / 2) ?? (last?.id === DEFAULT_LANE ? last : undefined);
  const order = slices.map((b) => b.id);
  if (order[order.indexOf(moving) + 1] === next?.id) return undefined;
  if (next) return { before: next.id, y: next.y };
  return last && { y: last.y + last.h };
}
