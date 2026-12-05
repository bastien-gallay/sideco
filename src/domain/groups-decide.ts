/** The gestures of a group (T456): gather the cards that say the same, take one out. */
import { type Command, CommandError } from "./commands.ts";
import type { BoardEvent } from "./events.ts";
import { gatherable, membersOf, withTheirGroups } from "./groups.ts";
import { requireElement } from "./guards.ts";
import { kinOf } from "./kin.ts";
import type { Board } from "./model.ts";

type Gathering = Extract<Command, { kind: "gather" | "ungather" }>;

/**
 * The events of gather or ungather: the cards named go into one group, the one any of them is in already, with the
 * cards of the other groups named; a card taken out leaves its group, with the last one left. None where the cards
 * already stand so. `key` names a group none of them is in yet.
 */
export function gathering(board: Board, cmd: Gathering, key: string): BoardEvent[] {
  const b = board.id;
  if (cmd.kind === "ungather") {
    const el = requireElement(board, cmd.id);
    const { group } = el;
    if (group === undefined) return [];
    // The last card left is no group: it leaves too, in the same gesture.
    const members = membersOf(board, group);
    const leaving = members.length <= 2 ? members : [el];
    return leaving.map((one): BoardEvent => ({ event: "ElementScattered", board: b, id: one.id, group }));
  }
  const named = cmd.ids.map((id) => requireElement(board, id));
  const [first] = named;
  if (!first || named.length < 2) throw new CommandError("gather needs two cards at least");
  for (const el of named)
    if (!gatherable(board, first, el)) throw new CommandError(`${el.id} cannot be gathered with ${first.id}`);
  const group = named.find((el) => el.group !== undefined)?.group ?? key;
  return withTheirGroups(board, named)
    .filter((el) => el.group !== group)
    .map((el): BoardEvent => ({ event: "ElementGathered", board: b, id: el.id, group }));
}

/** The event of `top`: the card goes on top of its pile; none where it is there already (T460). */
export function topping(board: Board, id: string): BoardEvent[] {
  const { group } = requireElement(board, id);
  // The pile as the page shows it: its top, and the cards under it (kin.ts).
  const kin = kinOf(board, id);
  if (group === undefined || !kin.gathered || (kin.parent === undefined && kin.children.length === 0))
    throw new CommandError(`${id} is in no pile`);
  return kin.parent === undefined
    ? []
    : [{ event: "ElementTopped", board: board.id, id, group, was: kin.parent }];
}
