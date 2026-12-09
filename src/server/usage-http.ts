/**
 * Where the companion hears the usage it notes (T576): each command of a batch,
 * once the batch is answered, and the counts the page sends of its own keys.
 */
import type { Command } from "../domain/commands.ts";
import { PAGE_GESTURES } from "../domain/usage-names.ts";
import { findBoard, type Workspace } from "../domain/workspace.ts";
import { json } from "./answers.ts";
import type { Outcome, Surface, Usage } from "./usage.ts";

/** The page sends its own names only: a cli or hook name is no count of its keys. */
const PAGE_NAMES: ReadonlySet<string> = new Set(PAGE_GESTURES);
/** More of one key in 30 seconds than a hand can type is not a count. */
const MOST = 10_000;
const SENDERS: readonly Surface[] = ["page", "cli", "hook"];

/**
 * What notes a batch, after its answer so the gesture waits for nothing (S438).
 * Its sender says where it comes from (`from`, else the command line): a hook's
 * commands are counted, the others are a line each, the page's with how they
 * were asked for. Nothing for a visitor, whose gestures are not this machine's
 * human's, nor while the journal is off.
 */
export function batchNoter(
  usage: Usage | undefined,
  visitor: unknown,
  batch: { from?: unknown; via?: unknown },
): (commands: readonly Command[], ws: Workspace, outcome: Outcome) => void {
  const surface = SENDERS.find((s) => s === batch.from) ?? "cli";
  const via = surface === "page" ? batch.via : undefined;
  return (commands, ws, outcome) => {
    if (visitor || !usage?.on() || commands.length === 0) return;
    setImmediate(() => {
      if (surface === "hook") for (const command of commands) usage.count("hook", command.kind);
      else
        usage.note(
          commands.map((command) => ({
            surface,
            name: command.kind,
            via,
            format: "board" in command ? findBoard(ws, String(command.board))?.format : undefined,
            outcome,
          })),
        );
    });
  };
}

/** One call of an MCP tool, by its tool and action, once answered. */
export function noteCall(usage: Usage | undefined, name: string, refused: boolean): void {
  if (usage?.on())
    setImmediate(() => usage.note([{ surface: "mcp", name, outcome: refused ? "refused" : "ok" }]));
}

/**
 * `/api/usage`: asked (GET), whether the journal takes the page's counts, so a
 * page sends nothing to be refused; posted, the counts of its own keys for the
 * last half minute, refused while the journal is off (D55 b).
 */
export function usageRoute(usage: Usage | undefined, request: Request): Promise<Response> | Response {
  if (request.method === "GET") return json({ on: usage?.on() === true });
  if (request.method === "POST") return usagePosted(usage, request);
  return json({ error: "not found" }, 404);
}

async function usagePosted(usage: Usage | undefined, request: Request): Promise<Response> {
  if (!usage?.on()) return json({ error: "the usage journal is off: sideco usage on" }, 403);
  const counts = ((await request.json().catch(() => ({}))) as { counts?: unknown } | null)?.counts;
  if (typeof counts !== "object" || counts === null) return json({ error: "`counts` is required" }, 400);
  for (const [name, n] of Object.entries(counts))
    if (PAGE_NAMES.has(name) && typeof n === "number" && n <= MOST) usage.count("page", name, n);
  return new Response(null, { status: 204 });
}
