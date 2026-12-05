/**
 * One space opened through a public host (T466): a tunnel brings the requests
 * of people the user trusts to this machine, under a name of its own. The
 * tunnel's door (Cloudflare Access) decides who comes in; here, what they reach.
 */

/** The public host a space is shared under, as `sideco share HOST` declares it. */
export interface Share {
  host: string;
  space: string;
}

/** Why a request or a share is refused, and with which HTTP status: the server says it in JSON. */
export interface Refusal {
  error: string;
  status: number;
}

/** The header Cloudflare Access sets on every request it let through. */
export const SIGNED_BY = "cf-access-authenticated-user-email";

/** What only this machine may ask of a space: speak as its agent, open its windows, stop it, read its folder. */
const LOCAL_ONLY: ReadonlySet<string> = new Set([
  "/mcp",
  "/api/open",
  "/api/open-file",
  "/api/stop",
  "/health",
]);

/** `HOST` or `HOST:PORT`, a dotted name: never this machine's own. */
const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?$/;
const OWN = /^(127\.0\.0\.1|localhost)(:\d+)?$/;

/**
 * What a request through the public host may not reach: undefined to let it
 * on, else the refusal. `space` is the space its path names, if one.
 */
export function throughShare(
  request: Request,
  share: Share,
  space: { id: string; rest: string | undefined } | undefined,
): Refusal | undefined {
  if (request.headers.get("host") !== share.host) return undefined;
  // Access lets nobody through unsigned: a request without it went round the door.
  if (!request.headers.get(SIGNED_BY)) return { error: "sign in through the door", status: 401 };
  if (!space) return { error: "only on this machine", status: 403 };
  if (space.id !== share.space) return unknownSpace(space.id);
  if (space.rest !== undefined && LOCAL_ONLY.has(space.rest))
    return { error: "only on this machine", status: 403 };
  return undefined;
}

/** The share a body of `POST /api/share` asks for: undefined to stop sharing, else a share or why not. */
export function shareOf(body: unknown, known: (space: string) => boolean): Share | Refusal | undefined {
  const { host, space } = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  if (host === undefined) return undefined;
  const name = typeof host === "string" ? host.toLowerCase() : "";
  if (!HOST.test(name) || OWN.test(name))
    return { error: `${String(host)} is not a public host`, status: 400 };
  if (typeof space !== "string" || !known(space)) return unknownSpace(String(space));
  return { host: name, space };
}

/** A space no project has, or one the public host does not open: the same answer, so nothing tells them apart. */
export const unknownSpace = (id: string): Refusal => ({ error: `no project has the id ${id}`, status: 404 });
