/**
 * A card put on a link (S526, T683, D80): `add TYPE "Title" --between A B` cuts the link A → B and links the
 * new card N on both sides, in the gesture that adds it, so that one undo takes it all back. A → N keeps the
 * link's name and its notes, as a flow's branch keeps leaving its decision; N → B takes `--edge`; a plain
 * relation stays plain on both halves. On any diagram. A link has no point of its own, only its two cards
 * (model.ts Edge): placed by hand, the card goes at its middle (by-hand.ts placeAdded).
 */
import { type Command, CommandError } from "./commands.ts";
import type { BoardEvent } from "./events.ts";
import type { Format } from "./formats.ts";
import { requireDiagram, requireLink } from "./guards.ts";
import { notesFollow } from "./link-notes.ts";
import { type Edge, kindOf } from "./model.ts";
import type { Board } from "./workspace.ts";

type Add = Extract<Command, { kind: "add" }>;

/** The link to cut, refused before anything is minted: with `--from`, off a diagram, or where none runs. */
export function linkToCut(board: Board, format: Format, cmd: Add): Edge | undefined {
  if (!cmd.between) return undefined;
  if (cmd.from !== undefined)
    throw new CommandError(
      "--between and --from both link the new card: give one, --between SRC DST (the link to cut) or --from ID (the card it follows)",
    );
  requireDiagram(format, "take no card on a link: --between works on a flow, a C4 or a class diagram");
  return requireLink(board, cmd.between.src, cmd.between.dst, true);
}

/** The link cut and laid again through the new card `id`: its name on the first half, `edgeLabel` on the second. */
export function cutThrough(board: Board, link: Edge, id: string, edgeLabel?: string): BoardEvent[] {
  const { src, dst } = link;
  const kind = kindOf(link);
  return [
    { event: "EdgeRemoved", board: board.id, src, dst },
    // The half that keeps the name stays the link of whoever drew it.
    { event: "EdgeAdded", board: board.id, src, dst: id, label: link.label, by: link.by, ...kind },
    { event: "EdgeAdded", board: board.id, src: id, dst, label: edgeLabel, ...kind },
    ...notesFollow(board, { src, dst }, { src, dst: id }),
  ];
}
