/**
 * The gestures of a card's parent (T455): attach a card to the one it is a part of, detach it, and the card
 * split from a story by Split into a task, attached rather than linked.
 */
import { type Command, CommandError } from "./commands.ts";
import type { BoardEvent } from "./events.ts";
import { requireElement } from "./guards.ts";
import type { Board } from "./model.ts";
import { holds } from "./parent.ts";
import { findElement } from "./workspace.ts";

type Attaching = Extract<Command, { kind: "attach" | "detach" }>;

/** The events of attach or detach; none where the card already stands so. */
export function attaching(board: Board, cmd: Attaching): BoardEvent[] {
  const el = requireElement(board, cmd.id);
  if (cmd.kind === "detach")
    return el.parent === undefined
      ? []
      : [{ event: "ElementDetached", board: board.id, id: el.id, parent: el.parent }];
  const parent = requireElement(board, cmd.parent);
  if (!holds(board, parent, el)) throw new CommandError(`${el.id} cannot be attached to ${parent.id}`);
  if (el.parent === parent.id) return [];
  return [{ event: "ElementAttached", board: board.id, id: el.id, parent: parent.id }];
}

/**
 * The card added from another: a part of it where its kind is (a task split from its story), else linked from
 * it. A name on the link keeps it a link.
 */
export function fromCard(
  board: Board,
  from: string,
  added: { id: string; type: string },
  label?: string,
): BoardEvent {
  const [attached] = label === undefined ? attachIfHeld(board, from, added) : [];
  return attached ?? { event: "EdgeAdded", board: board.id, src: from, dst: added.id, label };
}

/** The card added, attached to `parent` if that card can hold it: a task to its story, a container to its system. */
export function attachIfHeld(
  board: Board,
  parent: string | undefined,
  added: { id: string; type: string },
): BoardEvent[] {
  const holder = parent === undefined ? undefined : findElement(board, parent);
  return holder && holds(board, holder, added)
    ? [{ event: "ElementAttached", board: board.id, id: added.id, parent: holder.id }]
    : [];
}
