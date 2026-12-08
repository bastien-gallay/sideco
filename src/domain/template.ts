/**
 * A project template (T375, S52): a set of boards made in one batch, each from a model
 * file as `sideco export --format json` writes it and `sideco import` reads it. The
 * files are read in the order given; each board takes the slug of its title, free on
 * the project, and its cards keep their ids unless the project, or a board made before
 * it from the same template, already holds them: then they are given anew, links and
 * parts following, as an import does.
 *
 * Only model files make a template for now. A template is a folder, so another kind
 * of file, a batch as `sideco apply` reads it (S473), can join it later.
 */

import { freeBoardId } from "./board-from.ts";
import { type Command, CommandError, slugify } from "./commands.ts";
import { decide } from "./decide.ts";
import type { Recorded } from "./events.ts";
import { fromModel } from "./export/model.ts";
import { apply, type Workspace } from "./workspace.ts";

/** One file of a template: its name, to say which one is wrong, and what it holds. */
export interface TemplateFile {
  name: string;
  model: unknown;
}

/** The boards a template makes, by id in the order of its files, and the commands that make them. */
export function templateCommands(
  ws: Workspace,
  files: readonly TemplateFile[],
): { boards: string[]; commands: Command[] } {
  if (files.length === 0) throw new CommandError("a template holds at least one model file");
  // Each board is planned on the project as the boards before it leave it, so that no id is given twice.
  const planned = structuredClone(ws);
  const boards: string[] = [];
  const commands: Command[] = [];
  for (const file of files) {
    const made = planBoard(planned, file);
    boards.push(made.board);
    commands.push(...made.commands);
  }
  return { boards, commands };
}

function planBoard(planned: Workspace, file: TemplateFile): { board: string; commands: Command[] } {
  try {
    const title = (file.model as { title?: unknown } | null)?.title;
    const board = freeBoardId(planned, slugify(typeof title === "string" ? title : file.name));
    const commands = fromModel(file.model, board, planned);
    for (const command of commands) play(planned, command);
    return { board, commands };
  } catch (error) {
    if (error instanceof CommandError) throw new CommandError(`${file.name}: ${error.message}`);
    throw error;
  }
}

/** A command played on the plan as the companion will play it; a refusal is the file's. */
function play(planned: Workspace, command: Command): void {
  const decision = decide(planned, command, { actor: "agent" });
  if (decision.refused) throw new CommandError(decision.refused.replace(/^refused: /, ""));
  for (const event of decision.events)
    apply(planned, { seq: planned.seq + 1, ts: "", actor: "agent", ...event } as Recorded);
}
