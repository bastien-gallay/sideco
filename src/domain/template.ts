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
import { type Command, CommandError } from "./commands.ts";
import { decide } from "./decide.ts";
import type { Actor, Recorded } from "./events.ts";
import { fromModel, modelSlug, withoutOrigin } from "./export/model.ts";
import { versionMark } from "./journal-version.ts";
import { templateOrigins } from "./template-origins.ts";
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
  actor: Actor = "agent",
): { boards: string[]; commands: Command[] } {
  if (files.length === 0) throw new CommandError("a template holds at least one model file");
  // Each board is planned on the project as the boards before it leave it, so that no id is given twice.
  const planned = structuredClone(ws);
  // A new project's journal says no version yet: the companion marks it before the first board, and so does the plan.
  const mark = versionMark(planned, [{ kind: "create-board", board: "", title: "", format: "" }]);
  if (mark) apply(planned, { seq: planned.seq + 1, ts: "", actor: "system", ...mark } as Recorded);
  const made = files.map((file) => planBoard(planned, file, actor));
  // The card each board details, once all are made (T653).
  const origins = templateOrigins(files, made);
  for (const command of origins) play(planned, command, actor);
  return { boards: made.map((m) => m.board), commands: [...made.flatMap((m) => m.commands), ...origins] };
}

function planBoard(
  planned: Workspace,
  file: TemplateFile,
  actor: Actor,
): { board: string; commands: Command[] } {
  try {
    const board = freeBoardId(planned, modelSlug(file.model, file.name));
    // The card a board details is laid once all the boards are made (T653).
    const commands = fromModel(withoutOrigin(file.model), board, planned);
    for (const command of commands) play(planned, command, actor);
    return { board, commands };
  } catch (error) {
    if (error instanceof CommandError) throw new CommandError(`${file.name}: ${error.message}`);
    throw error;
  }
}

/**
 * A command played on the plan as the companion will play it; a refusal is the file's. The companion's own draft
 * (Hub.dispatch, src/server/hub.ts) also resolves aliases and marks gestures: a model's commands use neither.
 */
function play(planned: Workspace, command: Command, actor: Actor): void {
  const decision = decide(planned, command, { actor });
  if (decision.refused) throw new CommandError(decision.refused.replace(/^refused: /, ""));
  for (const event of decision.events)
    apply(planned, { seq: planned.seq + 1, ts: "", actor, ...event } as Recorded);
}
