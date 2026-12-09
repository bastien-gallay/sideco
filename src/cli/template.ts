/**
 * `sideco init --template NAME|DIR` (T375): the boards of a template made in a project, in one batch. A template is
 * one Sideco ships, by its name, or a folder of model files, as `sideco export --all` writes them, read in the
 * order of their names, numbers counted; another kind of file there is left for later (S473), and said nothing of.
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
  const names = folder ? readdirSync(dir).filter((name) => MODEL_FILE.test(name)) : [];
  // A folder of the project named design, with no model in it, does not hide the template of that name.
  const shipped = names.length === 0 ? findTemplate(dir) : undefined;
  if (shipped) return [...shipped.files];
  if (names.length === 0)
    throw new UsageError(
      `${dir} is not a template: ${TEMPLATES.map((t) => t.id).join(" or ")}, or a folder of .model.json files, as export --all -o DIR writes`,
    );
  // By number, as people count: 10-x comes after 2-x.
  return names
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .map((name) => ({ name, model: parsed(name, readFileSync(join(dir, name), "utf8")) }));
}

function parsed(name: string, text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new UsageError(`${name} is not JSON`);
  }
}

/** Makes the template's boards on the project, says which, and where the page opens them (T606). */
export async function fromTemplate(
  dir: string,
  ws: Workspace,
  actor: string,
  send: (commands: Command[]) => Promise<{ seq: number }>,
  url?: string,
): Promise<string> {
  const { boards, commands } = templateCommands(ws, readTemplate(dir), actor as Actor);
  const done = await send(commands);
  const count = `${boards.length} board${boards.length > 1 ? "s" : ""}`;
  const made = `made ${count} from the template (seq ${done.seq}): ${boards.join(", ")}`;
  return url ? `${made}\nopen them at ${url}, or run sideco open` : made;
}
