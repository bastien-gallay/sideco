/**
 * One space opened through a public host (T466): a tunnel brings the requests
 * of people the user trusts to this machine, under a name of its own. The
 * tunnel's door (Cloudflare Access) decides who comes in; here, what they reach.
 */
import { ACCESS_TOKEN, type Door, type KeysOf, type Signer, signerOf } from "./access.ts";

/** The public host a space is shared under, and the door it is behind, as `sideco share` declares them. */
export interface Share extends Door {
  host: string;
  space: string;
}

/** Why a request or a share is refused, and with which HTTP status: the server says it in JSON. */
export interface Refusal {
  error: string;
  status: number;
}

/** Where a public request goes instead: the shared space, for the host's root (T468). */
export interface Sent {
  to: string;
}

/** What only this machine may ask of a space: speak as its agent, open its windows, stop it, read its folder. */
const LOCAL_ONLY: ReadonlySet<string> = new Set([
  "/mcp",
  "/api/open",
  "/api/open-file",
  "/api/stop",
  "/health",
  // The agent's: what changed since its turn, and the wait for the next (T467).
  "/api/changes",
  "/api/wait",
]);

/** `HOST` or `HOST:PORT`, a dotted name: never this machine's own. */
const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?$/;
const OWN = /^(127\.0\.0\.1|localhost)(:\d+)?$/;
/** An Access team's name, the first label of `<team>.cloudflareaccess.com`; an aud is its tag. */
const TEAM = /^[a-z0-9-]+$/;
const AUD = /^[\w-]{8,128}$/;

/** The requests that came through the door, and who Access says sent each (T315). */
const visitors = new WeakMap<Request, Signer>();

/** Who sent `request` through the public host; undefined for one made on this machine. */
export const visitorOf = (request: Request): Signer | undefined => visitors.get(request);

/** A request the tunnel brought: Cloudflare sets its Cf-* headers, whatever Host it says (T467). */
function tunnelled(request: Request): boolean {
  for (const name of request.headers.keys()) if (name.startsWith("cf-")) return true;
  return false;
}

/**
 * What a public request may not reach: undefined to let it on, else the
 * refusal, or where the host's root sends a guest past the door. Public is
 * one for the shared host, or one the tunnel brought. `space` is the space its
 * path names, if one.
 */
export async function throughShare(
  request: Request,
  share: Share | undefined,
  space: { id: string; rest: string | undefined } | undefined,
  keys: KeysOf,
): Promise<Refusal | Sent | undefined> {
  const tunnel = tunnelled(request);
  if (!share) return tunnel ? { error: "nothing is shared", status: 403 } : undefined;
  if (!tunnel && request.headers.get("host") !== share.host) return undefined;
  // Access signs every request it lets through: one it did not sign went round the door.
  const signer = await signerOf(request.headers.get(ACCESS_TOKEN), share, keys);
  if (!signer) return { error: "sign in through the door", status: 401 };
  if (!space) return sharedRoot(request, share) ?? { error: "only on this machine", status: 403 };
  if (space.id !== share.space) return unknownSpace(space.id);
  if (space.rest !== undefined && LOCAL_ONLY.has(space.rest))
    return { error: "only on this machine", status: 403 };
  visitors.set(request, signer);
  return undefined;
}

/** A guest at the host's root goes on to the space it opens, the only one (T468). */
function sharedRoot(request: Request, share: Share): Sent | undefined {
  const url = new URL(request.url);
  return url.pathname === "/" && request.method === "GET"
    ? { to: `/w/${share.space}/${url.search}` }
    : undefined;
}

/** Why a visitor's batch is refused, if it is: through the door, a person writes, never this machine's agent (T315). */
export function visitorBarred(actor: string): string | undefined {
  return actor === "human" ? undefined : "through the public host, only a person writes";
}

/** The share a body of `POST /api/share` asks for: undefined to stop sharing, else a share or why not. */
export function shareOf(body: unknown, known: (space: string) => boolean): Share | Refusal | undefined {
  const { host, space, team, aud } = (typeof body === "object" && body !== null ? body : {}) as Record<
    string,
    unknown
  >;
  if (host === undefined) return undefined;
  const name = typeof host === "string" ? host.toLowerCase() : "";
  if (!HOST.test(name) || OWN.test(name))
    return { error: `${String(host)} is not a public host`, status: 400 };
  if (typeof team !== "string" || !TEAM.test(team))
    return { error: `${String(team)} is not a team of Cloudflare Access`, status: 400 };
  if (typeof aud !== "string" || !AUD.test(aud))
    return { error: `${String(aud)} is not the aud of an Access application`, status: 400 };
  if (typeof space !== "string" || !known(space)) return unknownSpace(String(space));
  return { host: name, space, team, aud };
}

/** A space no project has, or one the public host does not open: the same answer, so nothing tells them apart. */
export const unknownSpace = (id: string): Refusal => ({ error: `no project has the id ${id}`, status: 404 });
