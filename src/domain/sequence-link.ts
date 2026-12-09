/**
 * A message in one gesture (T584, S371, D48): on a sequence, a link between two participants is a message, the
 * card of its name linked from its sender and to its receiver (N337, N615), after the others. decide.ts adds it
 * as any card, then lays its link to the receiver, in one gesture: one undo takes all three back. A link with a
 * message or a return at one end stays a link.
 */
import { type Command, CommandError } from "./commands.ts";
import { drawnAsArrow, type ElementType, type Format } from "./formats.ts";
import { requireElement } from "./guards.ts";
import type { Board } from "./workspace.ts";

type Link = Extract<Command, { kind: "link" }>;

/**
 * The kind of the message the link says; undefined where the link is only a link, as one laid before (T584)
 * that this names again. A message has a name and a direction; only a message takes an alias.
 */
export function messageOf(board: Board, format: Format, cmd: Link): ElementType | undefined {
  const message = format.types.find((type) => type.arrow === "solid");
  const said = message !== undefined && saysMessage(board, format, cmd);
  if (!said) {
    if (cmd.alias !== undefined)
      throw new CommandError(
        "--alias names a message: only a link between two participants of a sequence adds one",
      );
    return undefined;
  }
  if (!cmd.label) throw new CommandError(`a message needs its name: link ${cmd.src} ${cmd.dst} "login"`);
  if (cmd.undirected)
    throw new CommandError("a message goes from its sender to its receiver: it has a direction");
  return message;
}

/** Both ends are participants, and no link joins them yet. */
function saysMessage(board: Board, format: Format, cmd: Link): boolean {
  const ends = [requireElement(board, cmd.src), requireElement(board, cmd.dst)];
  if (ends.some((end) => drawnAsArrow(format, end.type))) return false;
  return !board.edges.some((edge) => edge.src === cmd.src && edge.dst === cmd.dst);
}
