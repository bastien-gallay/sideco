/**
 * A message in one gesture (T584, S371, D48): on a sequence, a link between two participants is a message, the
 * card of its name linked from its sender and to its receiver (N337, N615), after the others. decide.ts adds it
 * as any card, then lays its link to the receiver, in one gesture: one undo takes all three back. A link with a
 * message or a return at one end stays a link.
 */
import type { Command } from "./commands.ts";
import { drawnAsArrow, type ElementType, type Format } from "./formats.ts";
import { requireElement } from "./guards.ts";
import type { Board } from "./workspace.ts";

type Link = Extract<Command, { kind: "link" }>;

/** The kind of the message the link says; undefined where the link is only a link. */
export function messageOf(board: Board, format: Format, cmd: Link): ElementType | undefined {
  const message = format.types.find((type) => type.arrow === "solid");
  if (!message) return undefined;
  const ends = [requireElement(board, cmd.src), requireElement(board, cmd.dst)];
  return ends.some((end) => drawnAsArrow(format, end.type)) ? undefined : message;
}
