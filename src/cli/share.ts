/**
 * `sideco share HOST --team TEAM --aud AUD [--space ID] [--owner EMAIL]`: one space opened through a public host, a
 * tunnel's, for people the user trusts (T466). `sideco share HOST --demo` opens
 * it to anyone, with no door, within limits (T497). `sideco share --stop` closes
 * it again; so does a restart of the companion.
 */

import { idOf } from "../server/start.ts";
import { type Args, UsageError } from "./args.ts";
import { answer, ClientError, type Server } from "./client.ts";

/** Asks the companion to share a space, or to stop; says what it now does. */
export async function share(server: Server, root: string, args: Args): Promise<string> {
  const stop = args.flags.has("stop");
  const demo = args.flags.has("demo") || undefined;
  const host = args.positional[0];
  const team = args.flags.get("team");
  const aud = args.flags.get("aud");
  if (!stop && (host === undefined || (!demo && (team === undefined || aud === undefined))))
    throw new UsageError(
      "share needs a host and its Access door: sideco share HOST --team TEAM --aud AUD [--space ID] [--owner EMAIL], sideco share HOST --demo [--space ID], or sideco share --stop",
    );
  const space = args.flags.get("space") ?? idOf(root);
  const owner = args.flags.get("owner");
  const response = await server.fetch(`${new URL(server.url).origin}/api/share`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(stop ? {} : { host, space, team, aud, owner, demo }),
  });
  const body = await answer<{
    shared?: { host: string; space: string; owner?: string; demo?: true } | null;
    error?: string;
  }>(response);
  if (!response.ok) throw new ClientError(body.error ?? `HTTP ${response.status}`);
  const { shared } = body;
  if (!shared) return "shared no more";
  const at = `shared at https://${shared.host}/w/${shared.space}/`;
  if (shared.demo)
    return `${at} as a demo: anyone writes, nobody hands over to Claude (sideco share --stop ends it)`;
  return `${at}${shared.owner ? `, ${shared.owner} alone sends to Claude` : ""} (Cloudflare Access lets people in; sideco share --stop ends it)`;
}
