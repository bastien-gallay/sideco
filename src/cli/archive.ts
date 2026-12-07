/**
 * `sideco archive [--board B] --to ARCHIVE [--dry-run]` (T442, S161): a board's
 * done cards to its archive in one gesture, one undo, under their ids, with their
 * links, notes and history, as `move --to-board` takes them. A done card a link
 * ties to a card still open stays, and is named with why.
 */
import { archiving } from "../domain/archive.ts";
import type { Command } from "../domain/commands.ts";
import { noBoard } from "../domain/guards.ts";
import { findBoard, type Workspace } from "../domain/workspace.ts";
import { UsageError } from "./args.ts";

export async function archive(
  ws: Workspace,
  board: string | undefined,
  to: string | undefined,
  dryRun: boolean,
  send: (commands: Command[]) => Promise<{ seq: number }>,
): Promise<string> {
  if (!board || !to) throw new UsageError("usage: sideco archive [--board B] --to ARCHIVE [--dry-run]");
  const from = findBoard(ws, board);
  if (!from) throw noBoard(ws, board);
  if (!findBoard(ws, to)) throw noBoard(ws, to);
  const { take, stay } = archiving(from);
  const stays = stay.map(({ id, open }) => `  ${id} stays: linked to ${open.join(", ")}, still open`);
  if (take.length === 0) return [`nothing to archive on "${board}"`, ...stays].join("\n");
  const cards = `${take.length} card${take.length > 1 ? "s" : ""}`;
  if (dryRun) return [`would archive ${cards} to ${to}: ${take.join(" ")}`, ...stays].join("\n");
  // An archive with no folder yet goes in its source's (T520).
  const done = await send([{ kind: "transfer", board, ids: take, to, file: true }]);
  return [`archived ${cards} to ${to} (seq ${done.seq}): ${take.join(" ")}`, ...stays].join("\n");
}
