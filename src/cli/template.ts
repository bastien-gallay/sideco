/**
 * `sideco init --template DIR` (T375): the boards of a template made in a project, in
 * one batch. A template is a folder of model files, as `sideco export --format json`
 * writes them, read in the order of their names; another kind of file is left for
 * later (S473), and said nothing of.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Command } from "../domain/commands.ts";
import type { Actor } from "../domain/events.ts";
import { type TemplateFile, templateCommands } from "../domain/template.ts";
import { findTemplate, TEMPLATES } from "../domain/templates.ts";
import type { Workspace } from "../domain/workspace.ts";
import { UsageError } from "./args.ts";

const MODEL_FILE = /\.model\.json$/;

/** How long the companion has for a template's boards: several boards in one batch, decided and journaled together. */
export const TEMPLATE_MS = 30_000;

/** The model files of a template: a folder, by name, else one Sideco ships, by its id. */
export function readTemplate(dir: string): TemplateFile[] {
  if (!dir) throw new UsageError("usage: sideco init --template NAME|DIR");
  const folder = statSync(dir, { throwIfNoEntry: false })?.isDirectory();
  const shipped = folder ? undefined : findTemplate(dir);
  if (shipped) return [...shipped.files];
  const names = folder ? readdirSync(dir).filter((name) => MODEL_FILE.test(name)) : [];
  if (names.length === 0)
    throw new UsageError(
      `${dir} is not a template: ${TEMPLATES.map((t) => t.id).join(" or ")}, or a folder of .model.json files, as export --format json writes`,
    );
  return names.sort().map((name) => ({ name, model: parsed(name, readFileSync(join(dir, name), "utf8")) }));
}

function parsed(name: string, text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new UsageError(`${name} is not JSON`);
  }
}

/** Makes the template's boards on the project, and says which. */
export async function fromTemplate(
  dir: string,
  ws: Workspace,
  actor: string,
  send: (commands: Command[]) => Promise<{ seq: number }>,
): Promise<string> {
  const { boards, commands } = templateCommands(ws, readTemplate(dir), actor as Actor);
  const done = await send(commands);
  const count = `${boards.length} board${boards.length > 1 ? "s" : ""}`;
  return `made ${count} from the template (seq ${done.seq}): ${boards.join(", ")}`;
}
