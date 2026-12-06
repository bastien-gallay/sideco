/**
 * `sideco reset SEED`: the demo's space made again from its seed, a batch as
 * `sideco apply` reads it, the companion running (T498). Infra's timer runs it;
 * the pages that follow the demo start over. Any other space is refused.
 */
import { readFileSync } from "node:fs";
import { parseBatch, UsageError } from "./argv.ts";
import { answer, ClientError, type Server } from "./client.ts";

/** `sideco reset SEED`: the seed read from its file, as the command line names it. */
export function resetFrom(server: Server, file: string | undefined, actor?: string): Promise<string> {
  if (!file) throw new UsageError("reset needs the seed: sideco reset SEED [--as human]");
  return reset(server, readFileSync(file, "utf8"), actor);
}

/** Asks the companion to reset the demo to `seed`, written by `actor`; says what it now holds. */
export async function reset(server: Server, seed: string, actor = "agent"): Promise<string> {
  const response = await server.fetch(`${server.url}/api/reset`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ actor, commands: parseBatch(seed, undefined) }),
  });
  const body = await answer<{ seq?: number; boards?: number; error?: string; index?: number }>(response);
  if (!response.ok) {
    const where = body.index === undefined ? "" : `command ${body.index + 1}: `;
    throw new ClientError(`${where}${body.error ?? `HTTP ${response.status}`}`);
  }
  return `the demo is back to its seed: ${body.boards} board${body.boards === 1 ? "" : "s"}, seq ${body.seq}`;
}
