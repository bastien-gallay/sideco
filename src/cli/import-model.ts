/**
 * `sideco import FILE [--id ID]`: a model file, as `export --format json`
 * writes it, laid again as a board, under the id given or one from its title.
 */
import { readFileSync } from "node:fs";
import type { Command } from "../domain/commands.ts";
import { fromModel, modelSlug, originLeftOut } from "../domain/export/model.ts";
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
  const id = args.flags.get("id") ?? modelSlug(model, file);
  const done = await send(fromModel(model, id, ws));
  // The card it details, when it could not come along, said with why (T574).
  const left = originLeftOut(model, id, ws);
  return `imported as board ${id} (seq ${done.seq})${left ? `; the card it details is left out: ${left}` : ""}`;
}
