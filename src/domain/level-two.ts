/**
 * A C4 container diagram from a context (S8): level 2 starts with all of level 1, copied under new ids with
 * the links between the cards, on a c4-container board where the system detailed is the frame its containers
 * will go in. The board details the system (S13): the system opens it, one board only; the links to the frame
 * wait on it, to go to a container later.
 */
import { freeBoardId } from "./board-from.ts";
import { type Command, CommandError, slugify } from "./commands.ts";
import { noBoard } from "./guards.ts";
import { type Board, findBoard, type Workspace } from "./workspace.ts";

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

/** The level 2 of `context`, titled `title`: a board that details the system, which opens it (S13). */
export function levelTwo(
  ws: Workspace,
  context: Board,
  title: string,
  system: string | undefined,
  given?: string,
): LevelTwo {
  if (context.format !== "c4-context")
    throw new CommandError(
      `${context.id} is a ${context.format} board: a container diagram starts from a c4-context`,
    );
  const id = detailed(context, system);
  const board = given ?? freeBoardId(ws, slugify(title));
  return {
    board,
    system: id,
    commands: [
      { kind: "create-board", board, title, format: "c4-container", origin: id },
      {
        kind: "copy",
        board: context.id,
        ids: context.elements.map((e) => e.id),
        to: board,
      },
    ],
  };
}

/**
 * `board new --from CONTEXT` in a batch (T607): the board and the copy of the context, read on the workspace as the
 * batch reaches it, so a context made earlier in the batch is there. Undefined for any other command.
 */
export function grownFrom(ws: Workspace, command: Command): Command[] | undefined {
  if (command.kind !== "create-board" || command.from === undefined) return undefined;
  const context = findBoard(ws, command.from);
  if (!context) throw noBoard(ws, command.from);
  return levelTwo(ws, context, command.title, command.system, command.board).commands;
}
