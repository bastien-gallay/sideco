/**
 * The slices of a story map (S376): each story is in one, by its `lane`. The
 * default slice, `slice-0`, comes with a board's first slice and stays under the
 * others; a story whose lane names no slice is in it, or in the last slice when
 * it was removed. Its empty label reads "To sort" in the reader's language until
 * it is named.
 */
import type { Locale, Text } from "./i18n.ts";
import type { Board, Element, Slice } from "./model.ts";

export const DEFAULT_SLICE = "slice-0";

export const slicesOf = (board: Board): readonly Slice[] => board.slices ?? [];

/** The name of the default slice until it is given one. */
const TO_SORT: Text = { en: "To sort", fr: "À trier" };

/** A slice's name: its own, else, for the default slice, "To sort" in the reader's language. */
export const sliceName = (slice: Slice, locale: Locale): string =>
  slice.label || (slice.id === DEFAULT_SLICE ? TO_SORT[locale] : slice.id);

/** The slice a story is in; none while the board has no slice. */
export function sliceOf(board: Board, story: Pick<Element, "lane">): string | undefined {
  const slices = slicesOf(board);
  if (slices.some((slice) => slice.id === story.lane)) return story.lane;
  if (slices.some((slice) => slice.id === DEFAULT_SLICE)) return DEFAULT_SLICE;
  return slices[slices.length - 1]?.id;
}

/**
 * The slices once `slice` is added before `before`, else just above the default
 * one, else last. The default slice comes with the first one, under it.
 */
export function withSlice(slices: readonly Slice[], slice: Slice, before?: string): Slice[] {
  const order = slices.filter((other) => other.id !== slice.id);
  if (order.length === 0 && slice.id !== DEFAULT_SLICE) order.push({ id: DEFAULT_SLICE, label: "" });
  const anchor = before ?? (order.some((other) => other.id === DEFAULT_SLICE) ? DEFAULT_SLICE : undefined);
  const at = anchor === undefined ? -1 : order.findIndex((other) => other.id === anchor);
  order.splice(at === -1 ? order.length : at, 0, slice);
  return order;
}

/** The slices once `slice` leaves; the default one alone, never named, leaves with it: the board has no slice again. */
export function withoutSlice(slices: readonly Slice[], slice: string): Slice[] {
  const left = slices.filter((other) => other.id !== slice);
  const [only, more] = left;
  return more === undefined && only?.id === DEFAULT_SLICE && only.label === "" ? [] : left;
}
