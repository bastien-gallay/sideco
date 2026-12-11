/**
 * What a card shows of its detail under its name (S14, T125, T410): prose cut to its lines, or a list, one item
 * a line, on a workshop that describes its cards.
 */
import type { Format } from "../formats.ts";
import type { Element } from "../workspace.ts";
import {
  BLURB_LINES,
  blurbHeight,
  CARD_W,
  type Card,
  charsFor,
  elementHeight,
  plainDetail,
  wrap,
} from "./scene.ts";

/** What a card shows of its detail under its name, on a format that shows it: prose cut to its lines, or a list. */
export function blurbOf(
  format: Format,
  e: Element,
  w: number,
  brief = false,
): Pick<Card, "blurb" | "listed"> {
  // A task under its story, in a kanban viewed folded, shows its name only (T696).
  if (brief || !format.describes || !e.detail) return {};
  const chars = Math.floor((charsFor(w) * 13) / 11);
  const most = format.look?.blurbLines ?? format.blurbLines ?? BLURB_LINES;
  if (format.describes === "list") {
    const items = listOf(e.detail, chars, most);
    return items ? { blurb: items, listed: true } : {};
  }
  const said = plainDetail(e.detail);
  return said ? { blurb: wrap(said, chars, most) } : {};
}

/**
 * A detail that is a list, one item a line, each cut to the card with …; past the
 * lines a card holds, the last says how many more (T410). None when it lists nothing.
 */
function listOf(detail: string, chars: number, most: number): string[] | undefined {
  const items = detail
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (items.length === 0) return undefined;
  const cut = items.map((item) => wrap(item, chars, 1)[0] ?? "");
  return cut.length <= most ? cut : [...cut.slice(0, most - 1), `… +${cut.length - most + 1}`];
}

/** How tall a card of a stack stands, the lines of its detail counted: the room a layout makes for it (T696). */
export function describedHeight(
  format: Format,
  e: Element,
  w = format.look?.width ?? CARD_W,
  brief = false,
): number {
  return elementHeight(e, charsFor(w)) + blurbHeight(blurbOf(format, e, w, brief).blurb?.length ?? 0);
}
