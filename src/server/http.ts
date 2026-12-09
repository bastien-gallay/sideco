/**
 * The HTTP face of the hub. Three channels, as few as the loop needs, and the past on demand:
 *
 *   GET  /api/events    server → page, Server-Sent Events, resumable by sequence;
 *                       with ?snapshot=1, opens on the workspace as it stands
 *   GET  /api/history   page → server, the older events, when the page needs its past
 *   POST /api/commands  page or CLI → server, an atomic batch
 *   GET  /api/wait      agent → server, a long poll that returns when the human hands over
 *
 * The server listens on the loopback interface only, and still refuses requests
 * that a web page on another origin could have made the browser send.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, normalize, sep } from "node:path";
import { type Command, parseCommand } from "../domain/commands.ts";
import { ACTORS, type Actor } from "../domain/events.ts";
import { DEFAULT_LOCALE } from "../domain/i18n.ts";
import { VERSION } from "../version.ts";
import { json, page as pageAnswer, sent } from "./answers.ts";
import { heldElsewhere } from "./claims.ts";
import { type CodeAge, staleNote } from "./code-age.ts";
import { history, stream } from "./events-stream.ts";
import { keptImage, servedImage } from "./files.ts";
import { Guide, going } from "./go.ts";
import { guard } from "./guard.ts";
import { atCommand, BatchError, type Hub } from "./hub.ts";
import { mcp } from "./mcp.ts";
import type { PageAt } from "./mcp-boards.ts";
import type { Page } from "./page.ts";
import { heardFrom } from "./peer.ts";
import { repoFile } from "./repo-file.ts";
import { limitsOf, reader, sayFor, toldTo, visitorBarred, visitorOf } from "./share.ts";
import { LONGEST, writingOf } from "./typing.ts";
import type { Usage } from "./usage.ts";
import { batchNoter, usageRoute } from "./usage-http.ts";

/** Where this workspace's page is, and how to show it: `/api/open` and the MCP tools say it alike (T463). */
export function pageOf(site: Site, url: URL): PageAt {
  return { origin: `${url.origin}${site.prefix ?? ""}`, show: site.show };
}

export interface Site {
  hub: Hub;
  page: Page;
  /** The workspace this server speaks for; callers check it before writing. */
  root: string;
  /** Where `sideco publish` writes; served read-only under /pub/. */
  siteDir: string;
  /** Shows the page at this address to the human on this machine; absent when the server cannot. */
  show?: (address: string) => Promise<boolean>;
  /** Where this workspace is served on a companion that serves several: `/w/<id>`. */
  prefix?: string;
  /** Opens a file of this machine with the system's own app; absent when the server cannot (T327). */
  openFile?: (path: string) => Promise<boolean>;
  /** How long a link waits for the open page to say it went (T378); GO_WAIT_MS unless a test says otherwise. */
  goWaitMs?: number;
  /** Binds a session to this workspace; returns the other workspace that holds it, if one does (T314). */
  claim?: (session: string) => string | undefined;
  /** How old the code this companion runs is: a stale one says so (T394). */
  code?: CodeAge;
  /** The public host this workspace is shared under, if it is (T466): the guard lets it in. */
  publicHost?: () => string | undefined;
  /** How often an open stream hears a keepalive; KEEPALIVE_MS unless a test says otherwise. */
  keepaliveMs?: number;
  /** Where the gestures are noted, when the human turned it on (T576); none in a test that does not ask. */
  usage?: Usage;
}

export interface ServerOptions extends Site {
  port: number;
}

/**
 * Answers one request. `keepOpen` is called for the requests that stay open by
 * design (the event stream, the long poll), so the caller can lift its idle timeout.
 */
export type Handler = (request: Request, keepOpen?: () => void) => Promise<Response>;

const MAX_WAIT_MS = 30 * 60 * 1000;

/** The whole HTTP behaviour, with no socket: the server and the tests call it the same way. */
export function handler(site: Site): Handler {
  const { prefix = "" } = site;
  return async (request, keepOpen = () => {}) => {
    const url = new URL(request.url);
    const refusal = guard(request, url, site.publicHost?.());
    if (refusal) return refusal;
    if (url.pathname.startsWith(`${prefix}/`)) url.pathname = url.pathname.slice(prefix.length);
    // A visitor's keys are theirs, not this machine's human's: to them, the journal is off (T576).
    if (url.pathname === "/api/usage")
      return usageRoute(visitorOf(request) ? undefined : site.usage, request);
    const read = request.method === "GET" ? got(site, request, url, keepOpen) : undefined;
    if (read) return read;
    if (request.method === "POST") return posted(site, request, url, keepOpen);
    return json({ error: "not found" }, 404);
  };
}

/** The reads: the page and its worker, the health note, the workspace, the stream, the past, a wait. */
function got(
  site: Site,
  request: Request,
  url: URL,
  keepOpen: () => void,
): Response | Promise<Response> | undefined {
  const { hub, page, root, siteDir } = site;
  switch (url.pathname) {
    case "/":
      return pageAnswer(page.html);
    case "/stream-worker.js":
      return new Response(page.worker, {
        headers: {
          "content-type": "text/javascript; charset=utf-8",
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
      });
    case "/health":
      return json({
        ok: true,
        name: "sideco",
        workspace: root,
        seq: hub.workspace.seq,
        listening: hub.listening,
        watching: hub.watching,
        // The links it serves: a CLI that meets a companion without /go/ gives the page's own (T393).
        links: "go",
        version: VERSION,
        ...staleNote(site.code),
      });
    case "/api/workspace":
      return sent(sayFor(visitorOf(request))(hub.workspace));
    case "/api/reader":
      return json(reader(visitorOf(request)));
    case "/api/events":
      keepOpen();
      return stream(site, request, url);
    case "/api/history":
      return history(hub, url, sayFor(visitorOf(request)), visitorOf(request)?.demo === true);
    case "/api/changes":
      return changes(site, url);
    case "/api/wait":
      keepOpen();
      return wait(site, request, url);
  }
  if (url.pathname.startsWith("/pub/")) return published(siteDir, url.pathname.slice("/pub/".length));
  if (url.pathname.startsWith("/go/")) return goFrom(site, request, url);
  if (url.pathname.startsWith("/files/"))
    return servedImage(site.hub.dataDir, url.pathname.slice("/files/".length));
  return undefined;
}

/** A link sent to the page already open (T378); its tab speaks as the page does. */
function goFrom(site: Site, request: Request, url: URL): Promise<Response> {
  const path = url.pathname.slice("/go/".length);
  const served = site.page.locale ?? DEFAULT_LOCALE;
  // In the demo the open pages are strangers': the link takes the visitor's own tab to the card, and moves none (T541).
  const guide = visitorOf(request)?.demo ? new Guide() : site.hub.guide;
  return going(guide, site.hub.workspace, path, site.prefix ?? "", served, site.goWaitMs);
}

/** The writes: a batch of commands, the page shown, a file opened. */
async function posted(site: Site, request: Request, url: URL, keepOpen: () => void): Promise<Response> {
  const { root, show, openFile } = site;
  switch (url.pathname) {
    case "/api/commands":
      return commands(site, request);
    // A tool call may wait for the human (sideco_turn's wait, T351): longer than the idle timeout.
    case "/mcp":
      keepOpen();
      return mcp(site, request);
    // A sandboxed shell cannot open a browser; this server, started outside it, can. Its own page only.
    case "/api/open":
      return json({ opened: show ? await show(pageOf(site, url).origin) : false });
    case "/api/open-file":
      return opening(root, request, openFile);
    case "/api/files":
      return files(site, request);
    // Where the human is writing, or that they stopped: held, never journaled (T449).
    case "/api/writing": {
      const body = (await request.json().catch(() => ({}))) as { tab?: unknown };
      if (typeof body.tab !== "string" || body.tab === "") return json({ error: "`tab` is required" }, 400);
      // Through the door, the person is the one Access signed for: the page cannot say it (T472).
      site.hub.typing.set(body.tab.slice(0, LONGEST), writingOf(body, visitorOf(request)?.email));
      return json({ ok: true });
    }
    case "/api/go-ack": {
      // A page out of sight says so (T518): the link's tab then shows the card itself.
      return site.hub.guide.acknowledged(await request.json().catch(() => ({})))
        ? json({ ok: true })
        : json({ error: "no link waits for this answer" }, 404);
    }
  }
  return json({ error: "not found" }, 404);
}

/** A pasted image kept beside the journal; anonymous ones are not kept under the demo's name (T497). */
const files = (site: Site, request: Request): Response | Promise<Response> =>
  visitorOf(request)?.demo
    ? json({ error: "the demo keeps no image" }, 403)
    : keptImage(site.hub.dataDir, request);

/** A file a card's detail names, opened by the system's app if the repository tracks it (T327). */
async function opening(root: string, request: Request, openFile: Site["openFile"]): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as { path?: unknown };
  if (typeof body.path !== "string") return json({ opened: false, error: "`path` must be a string" }, 400);
  const found = repoFile(root, body.path);
  // A refusal is an answer, not a fault: the page says it on the link.
  if ("error" in found) return json({ opened: false, error: found.error });
  return json({ opened: openFile ? await openFile(found.path) : false });
}

/** Listens on the loopback interface only. */
export function serve(options: ServerOptions): ReturnType<typeof Bun.serve> {
  return listenWith(handler(options), options.port);
}

/** Serves `handle` on the loopback interface, or on `hostname`: a container's every interface, say (T497). */
export function listenWith(
  handle: Handler,
  port: number,
  hostname = "127.0.0.1",
): ReturnType<typeof Bun.serve> {
  return Bun.serve({
    hostname,
    port,
    // Bun reads up to 128 MB by default: past an image or an agent's longest batch, nothing is read (T541).
    maxRequestBodySize: MAX_BODY_BYTES,
    fetch: (request, server) => {
      // Where it came from, as the socket says: the share's door reads it (T545).
      heardFrom(request, server.requestIP(request)?.address);
      return handle(request, () => server.timeout(request, 0));
    },
  });
}

/** The most a request carries: an image of 5 MB in base64, or an agent's batch of 500 commands at their longest. */
export const MAX_BODY_BYTES = 16 * 1024 * 1024;

/** Refuses a session another workspace holds (T314). */
function refused(site: Site, session: string | undefined): Response | undefined {
  const refusal = session ? heldElsewhere(site.claim, session) : undefined;
  return refusal === undefined ? undefined : json({ error: refusal }, 403);
}

async function commands(site: Site, request: Request): Promise<Response> {
  const { hub } = site;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "the body is not valid JSON" }, 400);
  }
  const batch = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const actor = ACTORS.find((a) => a === batch.actor);
  if (!actor) return json({ error: "`actor` must be human, agent or system" }, 400);
  if (!Array.isArray(batch.commands) || batch.commands.length === 0 || batch.commands.length > 500) {
    return json({ error: "`commands` must be a list of 1 to 500 commands" }, 400);
  }
  // Through the door, a person writes, never as this machine's agent (T315); their e-mail is the author.
  const visitor = visitorOf(request);
  // A stranger in the demo speaks for no session, and claims none (T541).
  const session =
    typeof batch.session === "string" && batch.session !== "" && !visitor?.demo
      ? batch.session.slice(0, 200)
      : undefined;
  const refusal = refused(site, session);
  if (refusal) return refusal;

  let parsed: Command[] = [];
  const note = batchNoter(site.usage, visitor, batch);
  try {
    parsed = batch.commands.map((raw, index) => atCommand(index, () => parseCommand(raw)));
    const barred = visitor && visitorBarred(visitor, actor, parsed);
    if (barred) return json({ error: barred }, 403);
    const together = batch.together === true;
    const context = { actor: actor as Actor, session, together, author: visitor?.email };
    const done = hub.dispatch(parsed, context, limitsOf(visitor));
    note(parsed, hub.workspace, "ok");
    const { warnings } = done;
    return json({
      seq: hub.workspace.seq,
      minted: done.minted,
      events: done.events.length,
      ...(warnings.length > 0 ? { warnings } : {}),
    });
  } catch (error) {
    if (error instanceof BatchError) {
      note(parsed, hub.workspace, "refused");
      return json({ error: toldTo(visitor, error.message), index: error.index }, 400);
    }
    throw error;
  }
}

function changes(site: Site, url: URL): Response {
  const { hub } = site;
  const session = url.searchParams.get("session");
  if (!session) return json({ error: "`session` is required" }, 400);
  const refusal = refused(site, session);
  if (refusal) return refusal;
  if (url.searchParams.get("when") === "passed" && !hub.hasPendingTurn(session)) {
    return json({ text: "", count: 0, upTo: hub.workspace.seq, passed: false });
  }
  return json(hub.changesFor(session, url.searchParams.get("ack") === "1"));
}

async function wait(site: Site, request: Request, url: URL): Promise<Response> {
  const { hub } = site;
  const session = url.searchParams.get("session");
  if (!session) return json({ error: "`session` is required" }, 400);
  const refusal = refused(site, session);
  if (refusal) return refusal;
  const timeout = Math.min(Math.max(Number(url.searchParams.get("timeout")) || 0, 0), MAX_WAIT_MS);
  request.signal.addEventListener("abort", () => hub.abandon(session));
  const outcome = await hub.waitForTurn(session, timeout);
  const text = outcome === "passed" ? hub.changesFor(session, true).text : "";
  return json({ outcome, text });
}

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  svg: "image/svg+xml",
  json: "application/json; charset=utf-8",
};

/** A path as it was escaped in the address; undefined for one no browser writes (T548). */
function decoded(path: string): string | undefined {
  try {
    return decodeURIComponent(path);
  } catch {
    return undefined;
  }
}

function published(siteDir: string, path: string): Response {
  const said = decoded(path);
  if (said === undefined) return json({ error: "a malformed path" }, 400);
  const file = normalize(join(siteDir, said || "index.html"));
  if (!file.startsWith(siteDir + sep) || !existsSync(file) || !statSync(file).isFile())
    return json({ error: "not published" }, 404);
  const extension = file.split(".").pop() ?? "";
  const type = TYPES[extension] ?? "application/octet-stream";
  // What a browser draws runs under the companion's origin: under the pages' policy, its own scripts alone (T544).
  if (extension === "html" || extension === "svg") return pageAnswer(readFileSync(file, "utf8"), type);
  return new Response(Bun.file(file), {
    headers: { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}
