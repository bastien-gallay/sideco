/**
 * A C4 container diagram from a context (S8): level 2 starts with all of level 1, copied under new ids with
 * the links between the cards, on a c4-container board where the system detailed is the frame its containers
 * will go in. Its detail points back at level 1; the links to it wait on it, to go to a container later.
 */
import { freeBoardId } from "./board-from.ts";
import { LIMITS } from "./command-fields.ts";
import { type Command, CommandError, slugify } from "./commands.ts";
import type { Board, Workspace } from "./workspace.ts";

/** The board made, the commands that make it in one gesture, and the system of level 1 it details. */
export interface LevelTwo {
  board: string;
  commands: Command[];
  system: string;
}

/** The system detailed: the one named, else the only one; a context with several says which there are. */
function detailed(context: Board, named: string | undefined): string {
  const systems = context.elements.filter((e) => e.type === "system").map((e) => e.id);
  if (named !== undefined) {
    if (!context.elements.some((e) => e.id === named)) throw new CommandError(`no ${named} on ${context.id}`);
    if (!systems.includes(named))
      throw new CommandError(`${named} is not a system: give one of ${systems.join(", ")}`);
    return named;
  }
  if (systems.length === 1) return systems[0] as string;
  if (systems.length === 0) throw new CommandError(`${context.id} has no system to detail`);
  throw new CommandError(
    `${context.id} has several systems: say which with --system (${systems.join(", ")})`,
  );
}

/** Its detail, and under it the address of the card at level 1: the detail clipped to make room, never the address. */
function pointingBack(detail: string, context: string, id: string, address: string): string {
  const back = `[↑ ${context} · ${id}](${address})`;
  const room = LIMITS.detail - back.length - 2;
  // By code points, the room by UTF-16 units: an emoji at the cut is kept whole or left out, never halved.
  let kept = "";
  for (const point of detail) {
    if (kept.length + point.length > room) break;
    kept += point;
  }
  kept = kept.trimEnd();
  return kept ? `${kept}\n\n${back}` : back;
}

/** The level 2 of `context`, titled `title`; `address` gives a level 1 card's link, as `sideco url` prints it. */
export function levelTwo(
  ws: Workspace,
  context: Board,
  title: string,
  system: string | undefined,
  address: (id: string) => string,
  given?: string,
): LevelTwo {
  if (context.format !== "c4-context")
    throw new CommandError(
      `${context.id} is a ${context.format} board: a container diagram starts from a c4-context`,
    );
  const id = detailed(context, system);
  const detail = context.elements.find((e) => e.id === id)?.detail ?? "";
  const board = given ?? freeBoardId(ws, slugify(title));
  return {
    board,
    system: id,
    commands: [
      { kind: "create-board", board, title, format: "c4-container" },
      {
        kind: "copy",
        board: context.id,
        ids: context.elements.map((e) => e.id),
        to: board,
        detailOf: { id, detail: pointingBack(detail, context.id, id, address(id)) },
      },
    ],
  };
}
