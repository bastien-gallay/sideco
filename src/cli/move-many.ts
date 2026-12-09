/**
 * `sideco move ID... --lane L | --col N [--before ID]` (T638): several cards to one column or one step, as the page
 * moves those chosen together. Sent as one gesture: one undo takes them all back.
 */
import type { Command } from "../domain/commands.ts";
import { describeDone } from "../domain/describe.ts";
import { VERBS } from "../domain/verbs.ts";
import { type Args, UsageError } from "./args.ts";
import type { Posted } from "./client.ts";

type Send = (commands: Command[]) => Promise<Posted>;

/** The cards of a line moved together, and what it said; undefined for a line that moves one card, or elsewhere. */
export async function movingMany(
  verb: string,
  args: Args,
  board: () => string | undefined,
  send: Send,
): Promise<string | undefined> {
  const { positional: ids, flags } = args;
  if (verb !== "move" || ids.length < 2 || !(flags.has("lane") || flags.has("col"))) return undefined;
  if (flags.has("to-board") || flags.has("to-new-board")) return undefined;
  const col = flags.get("col");
  if (col !== undefined && !/^\d+$/.test(col))
    throw new UsageError(`--col takes a whole number, got "${col}"`);
  const on = board();
  if (on === undefined) throw new UsageError("move needs a board: --board B");
  const where = {
    col: col === undefined ? undefined : Number(col),
    lane: flags.get("lane"),
    before: flags.get("before"),
  };
  const done = await send(ids.map((card) => VERBS.move({ card, ...where }, on) as Command));
  return describeDone(undefined, done.seq);
}
