/**
 * `sideco import FILE [--id ID]`: a model file, as `export --format json`
 * writes it, laid again as a board, under the id given or one from its title.
 */
import { readFileSync } from "node:fs";
import { type Command, slugify } from "../domain/commands.ts";
import { fromModel } from "../domain/export/model.ts";
import type { Workspace } from "../domain/workspace.ts";
import { type Args, UsageError } from "./args.ts";

export async function importModel(
  args: Args,
  ws: Workspace,
  send: (commands: Command[]) => Promise<{ seq: number }>,
): Promise<string> {
  const file = args.positional[0];
  if (!file) throw new UsageError("usage: sideco import FILE [--id ID]");
  const model: unknown = JSON.parse(readFileSync(file, "utf8"));
  const title = (model as { title?: unknown }).title;
  const id =
    args.flags.get("id") ??
    slugify(typeof title === "string" ? title : file.replace(/^.*\//, "").replace(/\..*$/, ""));
  const done = await send(fromModel(model, id, ws));
  return `imported as board ${id} (seq ${done.seq})`;
}
