/**
 * One space opened through a public host (T466): a tunnel brings the requests
 * of people the user trusts to this machine, under a name of its own. The
 * tunnel's door (Cloudflare Access) decides who comes in; here, what they reach.
 */
import type { Command } from "../domain/commands.ts";
import { personOf } from "../domain/person.ts";
import { whoseTrail } from "../domain/undo.ts";
import { ACCESS_TOKEN, type Door, type KeysOf, type Signer, signerOf } from "./access.ts";
import { demoBatch, demoBody, overDemo } from "./demo.ts";
import type { Within } from "./hub.ts";
import { fromLoopback } from "./peer.ts";
import { Refused } from "./refused.ts";

/** The commands on no board that are still the boards' own, not a session's: a visitor of the demo sends them. */
const BOARDS_OWN: ReadonlySet<string> = new Set(["colour-label", "rename-folder"]);

/** The public host a space is shared under, and the door it is behind, as `sideco share` declares them. */
export type Share = SharedHost & (Door | Demo);

interface SharedHost {
  host: string;
  space: string;
  /** The e-mail of the one person who hands over to Claude through the host (T470); none, nobody does. */
  owner?: string;
}

/** No door at all: anyone writes, as nobody, within limits (T497). */
interface Demo {
  demo: true;
}

/** Whether a share is the demo, with no door, rather than one behind Access. */
export const isDemo = (share: Share): share is SharedHost & Demo => "demo" in share;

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
  // The demo's reset, by infra's timer on the machine (T498).
  "/api/reset",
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
/** An e-mail as Access says it, enough to tell one from a mistyped flag. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Someone Access let through, and whether they are the share's owner (T470). */
export interface Visitor extends Signer {
  owns: boolean;
  /** The share's owner, by the part of their e-mail before its @: all a guest may read of it (T474). */
  ownerName?: string;
  /** Come in to the demo, through no door (T497). */
  demo?: true;
}

/** The requests that came through the door, and who Access says sent each (T315). */
const visitors = new WeakMap<Request, Visitor>();

/** Who sent `request` through the public host; undefined for one made on this machine. */
export const visitorOf = (request: Request): Visitor | undefined => visitors.get(request);

/** What bounds the workspace a visitor's batch leads to: the demo's limits, else none (T497). Its batch length, visitorBarred. */
export const limitsOf = (visitor: Visitor | undefined): Within | undefined =>
  visitor?.demo ? overDemo : undefined;

/** Whether a visitor hands over to Claude: on this machine, always; through the door, the owner alone (T470). */
export const handsOver = (visitor: Visitor | undefined): boolean => visitor?.owns ?? true;

/**
 * What api/reader tells the page of its reader: whether they hand over (T470),
 * whose undo trail is theirs (T473), and, through the door, the owner's name (T474).
 */
export const reader = (
  visitor: Visitor | undefined,
): { handsOver: boolean; trail: string; owner?: string } => ({
  handsOver: handsOver(visitor),
  // A guest's trail as their page is sent it: without their e-mail (T477).
  trail: personOf(whoseTrail({ actor: "human", author: visitor?.email })),
  ...(visitor?.ownerName ? { owner: visitor.ownerName } : {}),
});

/** The fields that name a person by their e-mail, in what the page is sent. */
const AUTHORS: ReadonlySet<string> = new Set(["author", "byAuthor", "addedBy"]);

/** JSON as a guest's page is sent it: a person by the part of their e-mail before its @, trails too (T477). */
const guestJson = (value: unknown): string => JSON.stringify(value, guestField);

/** One field of it: an author cut, the trails under their people cut. */
function guestField(key: string, field: unknown): unknown {
  if (AUTHORS.has(key) && typeof field === "string") return personOf(field);
  if (key !== "trails" || typeof field !== "object" || field === null) return field;
  return Object.fromEntries(Object.entries(field).map(([who, trail]) => [personOf(who), trail]));
}

/** An e-mail anywhere in a text the companion wrote. */
const ANY_EMAIL = /[^\s@"'()]+@[^\s@"'()]+\.[^\s@"'()]+/g;

/** A message the companion writes, as `visitor` reads it: a person by the part of their e-mail before its @ (T477). */
export const toldTo = (visitor: Visitor | undefined, text: string): string =>
  visitor ? text.replace(ANY_EMAIL, personOf) : text;

/** How the page of `visitor` is sent data: whole on this machine, a guest's without e-mails (T477). */
export const sayFor = (visitor: Visitor | undefined): ((value: unknown) => string) =>
  visitor ? guestJson : JSON.stringify;

/** A request the tunnel brought: Cloudflare sets its Cf-* headers, whatever Host it says (T467). */
function tunnelled(request: Request): boolean {
  for (const name of request.headers.keys()) if (name.startsWith("cf-")) return true;
  return false;
}

/**
 * A request from outside this machine: the tunnel's; and in the demo, one from another address than the loopback,
 * whatever its headers say (T545). In a container the host and the tunnel come from the bridge's gateway; the gate's
 * `GET /health` stays readable from there, as before.
 */
function fromOutside(request: Request, share: Share | undefined): boolean {
  if (tunnelled(request)) return true;
  if (!share || !isDemo(share) || fromLoopback(request)) return false;
  return !(request.method === "GET" && new URL(request.url).pathname === "/health");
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
  const outside = fromOutside(request, share);
  if (!share) return outside ? { error: "nothing is shared", status: 403 } : undefined;
  if (!outside && request.headers.get("host") !== share.host) return undefined;
  // Access signs every request it lets through: one it did not sign went round the door. The demo has none.
  const signer = isDemo(share) ? {} : await signerOf(request.headers.get(ACCESS_TOKEN), share, keys);
  if (!signer) return { error: "sign in through the door", status: 401 };
  if (!space) return sharedRoot(request, share) ?? { error: "only on this machine", status: 403 };
  if (space.id !== share.space) return unknownSpace(space.id);
  const barred = barredHere(request, share, space.rest);
  if (barred) return barred;
  visitors.set(request, {
    ...signer,
    owns: share.owner !== undefined && signer.email?.toLowerCase() === share.owner,
    ...(share.owner ? { ownerName: personOf(share.owner) } : {}),
    ...(isDemo(share) ? { demo: true } : {}),
  });
  return undefined;
}

/** What a guest may not ask of the space: this machine's routes; and in the demo, where anyone writes, a body weighed too heavy before it is read (T541). */
function barredHere(request: Request, share: Share, rest: string | undefined): Refusal | undefined {
  if (rest !== undefined && LOCAL_ONLY.has(rest)) return { error: "only on this machine", status: 403 };
  return isDemo(share) ? demoBody(request) : undefined;
}

/** A guest at the host's root goes on to the space it opens, the only one (T468). */
function sharedRoot(request: Request, share: Share): Sent | undefined {
  const url = new URL(request.url);
  return url.pathname === "/" && request.method === "GET"
    ? { to: `/w/${share.space}/${url.search}` }
    : undefined;
}

/**
 * Why a visitor's batch is refused, if it is: through the door, a person
 * writes, never this machine's agent (T315), and hands over to Claude only
 * if they own the share (T470).
 */
export function visitorBarred(
  visitor: Visitor,
  actor: string,
  commands: readonly Command[],
): string | undefined {
  if (actor !== "human") return "through the public host, only a person writes";
  if (!handsOver(visitor) && commands.some((command) => command.kind === "pass" && command.to === "agent"))
    return "through the public host, only the owner hands over to Claude";
  if (!visitor.demo) return undefined;
  // A session's commands come from an agent's hooks: a stranger has none to send (T541). A label's colour, and a
  // folder renamed, are the boards' (T686).
  if (commands.some((command) => !("board" in command) && !BOARDS_OWN.has(command.kind)))
    return "the demo takes no session's commands";
  return demoBatch(commands.length);
}

/** The share a body of `POST /api/share` asks for: undefined to stop sharing, else a share or why not. */
export function shareOf(body: unknown, known: (space: string) => boolean): Share | Refusal | undefined {
  const fields = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const { host, space } = fields;
  if (host === undefined) return undefined;
  const name = typeof host === "string" ? host.toLowerCase() : "";
  if (!HOST.test(name) || OWN.test(name))
    return { error: `${String(host)} is not a public host`, status: 400 };
  const door = fields.demo === true ? demoOf(fields) : doorOf(fields);
  if ("error" in door) return door;
  if (typeof space !== "string" || !known(space)) return unknownSpace(String(space));
  return { host: name, space, ...door };
}

/** The Access door a share names, and who owns it; or why not. */
function doorOf({ team, aud, owner }: Record<string, unknown>): (Door & { owner?: string }) | Refusal {
  if (typeof team !== "string" || !TEAM.test(team))
    return { error: `${String(team)} is not a team of Cloudflare Access`, status: 400 };
  if (typeof aud !== "string" || !AUD.test(aud))
    return { error: `${String(aud)} is not the aud of an Access application`, status: 400 };
  const owns = ownerOf(owner);
  return typeof owns === "object" ? owns : { team, aud, owner: owns };
}

/** The demo a companion starts as (`sideco serve --demo HOST`): `space` open to anyone at `host`, or why not. */
export function demoAt(host: string, space: string): Share {
  const share = shareOf({ host, space, demo: true }, () => true);
  if (share === undefined || "error" in share) throw new Refused(share?.error ?? "a demo needs a host");
  return share;
}

/** A demo: no door, and nobody who hands over to Claude (T497). */
function demoOf({ team, aud, owner }: Record<string, unknown>): Demo | Refusal {
  if (team !== undefined || aud !== undefined)
    return { error: "a demo has no door: --demo goes without --team and --aud", status: 400 };
  if (owner !== undefined) return { error: "a demo has no owner: nobody hands over to Claude", status: 400 };
  return { demo: true };
}

/** The owner `--owner` names, as Access writes e-mails; undefined for none, a refusal for no e-mail (T470). */
function ownerOf(owner: unknown): string | Refusal | undefined {
  if (owner === undefined) return undefined;
  if (typeof owner === "string" && EMAIL.test(owner)) return owner.toLowerCase();
  return { error: `${String(owner)} is not an e-mail`, status: 400 };
}

/** A space no project has, or one the public host does not open: the same answer, so nothing tells them apart. */
export const unknownSpace = (id: string): Refusal => ({ error: `no project has the id ${id}`, status: 404 });
