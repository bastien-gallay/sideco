/**
 * A message in one gesture (T584, S371, D48): on a sequence, a link between two participants is a message, the
 * card of its name linked from its sender and to its receiver (N337, N615), after the others. Its events are one
 * gesture, so one undo takes all three back. A link with a message or a return at one end stays a link.
 */
import type { Command } from "./commands.ts";
import type { BoardEvent } from "./events.ts";
import type { Format } from "./formats.ts";
import { requireElement } from "./guards.ts";
import { mint } from "./minting.ts";
import { placeNew } from "./placement.ts";
import type { Board, Workspace } from "./workspace.ts";

type Link = Extract<Command, { kind: "link" }>;

/** The message the link says, its card and its two links; undefined where the link is only a link. */
export function messageLinked(
  ws: Workspace,
  board: Board,
  format: Format,
  cmd: Link,
): { events: BoardEvent[]; minted: string } | undefined {
  if (format.layout !== "sequence") return undefined;
  const message = format.types.find((type) => type.arrow === "solid");
  const ends = [requireElement(board, cmd.src), requireElement(board, cmd.dst)];
  const arrow = (type: string) => format.types.some((kind) => kind.id === type && kind.arrow);
  if (!message || ends.some((end) => arrow(end.type))) return undefined;
  const id = mint(ws, message.prefix);
  const b = board.id;
  const { col, lane } = placeNew(board, format, message, {});
  return {
    events: [
      { event: "ElementAdded", board: b, id, type: message.id, label: cmd.label ?? "", col, lane },
      { event: "EdgeAdded", board: b, src: cmd.src, dst: id },
      { event: "EdgeAdded", board: b, src: id, dst: cmd.dst },
    ],
    minted: id,
  };
}
