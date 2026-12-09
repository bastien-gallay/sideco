/**
 * Where the companion hears the usage it notes (T576): each command of a batch,
 * once the batch is answered, and the counts the page sends of its own keys.
 */
import type { Command } from "../domain/commands.ts";
import type { Actor } from "../domain/events.ts";
import { HOOK_KINDS, PAGE_GESTURES } from "../domain/usage-names.ts";
import { findBoard, type Workspace } from "../domain/workspace.ts";
import { json } from "./answers.ts";
import type { Outcome, Usage } from "./usage.ts";

const PAGE_NAMES: ReadonlySet<string> = new Set(PAGE_GESTURES);
/** More of one key in 30 seconds than a hand can type is not a count. */
const MOST = 10_000;

/** What notes a batch of `actor`'s; nothing for a visitor, whose gestures are theirs, not this machine's human's. */
export function batchNoter(
  usage: Usage | undefined,
  visitor: unknown,
  actor: Actor,
  via: unknown,
): (commands: readonly Command[], ws: Workspace, outcome: Outcome) => void {
  return (commands, ws, outcome) =>
    noteBatch(visitor ? undefined : usage, { commands, actor, via }, ws, outcome);
}

/**
 * Notes each command of a batch after the answer, so the gesture waits for
 * nothing (S438): the human's are the page's, with how they were asked for; a
 * session's own are a hook's, counted; the rest are the command line's.
 */
export function noteBatch(
  usage: Usage | undefined,
  batch: { commands: readonly Command[]; actor: Actor; via: unknown },
  ws: Workspace,
  outcome: Outcome,
): void {
  if (!usage) return;
  setImmediate(() => {
    for (const command of batch.commands) {
      if (HOOK_KINDS.has(command.kind)) {
        usage.count("hook", command.kind);
        continue;
      }
      const board =
        "board" in command && typeof command.board === "string" ? findBoard(ws, command.board) : undefined;
      const human = batch.actor === "human";
      usage.note({
        surface: human ? "page" : "cli",
        name: command.kind,
        via: human ? batch.via : undefined,
        format: board?.format,
        outcome,
      });
    }
  });
}

/** The page's counts of its own keys, for the last half minute; refused while usage is off (D55 b). */
export async function usagePosted(usage: Usage | undefined, request: Request): Promise<Response> {
  if (!usage?.on()) return json({ error: "the usage journal is off: sideco usage on" }, 403);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "the body is not valid JSON" }, 400);
  }
  const counts = (body as { counts?: unknown } | null)?.counts;
  if (typeof counts !== "object" || counts === null) return json({ error: "`counts` is required" }, 400);
  for (const [name, n] of Object.entries(counts))
    if (PAGE_NAMES.has(name) && typeof n === "number" && n <= MOST) usage.count("page", name, n);
  return new Response(null, { status: 204 });
}

/** One call of an MCP tool, by its tool and action, once answered. */
export function noteCall(usage: Usage | undefined, name: string, refused: boolean): void {
  if (usage) setImmediate(() => usage.note({ surface: "mcp", name, outcome: refused ? "refused" : "ok" }));
}
