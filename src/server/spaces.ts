/**
 * One companion, many projects. Each project is a space under `/w/<id>/`, with
 * its own hub on its own journal, opened the first time a request names it.
 * The companion's own address says who it is and leads to the spaces.
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Command, parseCommand } from "../domain/commands.ts";
import { ACTORS, type Actor } from "../domain/events.ts";
import { VERSION } from "../version.ts";
import { accessKeys, type KeysOf } from "./access.ts";
import { Claims } from "./claims.ts";
import { type CodeAge, staleNote } from "./code-age.ts";
import { deadLinks } from "./dead-links.ts";
import { guard } from "./guard.ts";
import { idOf, rootOf, workspaces } from "./home.ts";
import { type Handler, handler } from "./http.ts";
import { atCommand, BatchError, Hub } from "./hub.ts";
import { openJournal } from "./journal.ts";
import { entries, lobby } from "./lobby.ts";
import { alive } from "./lock.ts";
import type { Page } from "./page.ts";
import { Refused } from "./refused.ts";
import { seedJournal } from "./reset.ts";
import { isDemo, type Refusal, type Share, shareOf, throughShare, unknownSpace } from "./share.ts";
import { Usage } from "./usage.ts";

/**
 * What the companion and a command line must agree on to talk. A command line
 * refuses a companion that speaks another: raise it when the HTTP contract changes.
 */
export const PROTOCOL = 1;

export interface Space {
  id: string;
  root: string;
  hub: Hub;
  handle: Handler;
}

export interface SpacesOptions {
  page: Page;
  /** The companion's address, with no path: `http://127.0.0.1:4747`. */
  base: string;
  dataDir: (root: string) => string;
  show?: (address: string) => Promise<boolean>;
  /** Opens a file of a project with the system's own app (T327). */
  openFile?: (path: string) => Promise<boolean>;
  /** Called when the last open space is closed: the companion is of no more use. */
  onEmpty?: () => void;
  /** How old the code this companion runs is (T394). */
  code?: CodeAge;
  /** The keys of Access teams, to check a shared space's tokens (T467); fetched from Cloudflare unless a test says. */
  accessKeys?: KeysOf;
}

/** Where an older command line looks for the companion of a project: it still finds it there. */
const noteOf = (dir: string): string => join(dir, "server.json");

export class Spaces {
  private readonly open = new Map<string, Space>();
  /** Which space each session speaks for (T314). */
  private readonly claims = new Claims();
  /** The space opened through a public host, if one is (T466); never kept: a restart ends it. */
  private shared: Share | undefined;

  /** The keys a public request's token is checked with (T467). */
  readonly keys: KeysOf;

  /** The gestures of every project, noted when the human turned it on (T576). */
  private readonly usage = new Usage();

  constructor(private readonly options: SpacesOptions) {
    this.keys = options.accessKeys ?? accessKeys();
  }

  /** How old the code of this companion is, for its own health note (T394). */
  get code(): CodeAge | undefined {
    return this.options.code;
  }

  get share(): Share | undefined {
    return this.shared;
  }

  /** Opens a space through a public host, or with none, closes it to it again (T466). */
  shareWith(share: Share | undefined): void {
    this.shared = share;
  }

  /** The space of `root`, opened if need be. */
  of(root: string): Space | undefined {
    return this.byId(idOf(root));
  }

  /** The space an id names, opened if need be; undefined for an id no project has. */
  byId(id: string): Space | undefined {
    const known = this.open.get(id);
    if (known) return known;
    const root = rootOf(id);
    if (root === undefined) return undefined;
    const dir = this.options.dataDir(root);
    if (heldElsewhere(noteOf(dir))) throw new Held(root);
    mkdirSync(dir, { recursive: true });
    const hub = new Hub(openJournal(dir), undefined, deadLinks(root));
    const prefix = `/w/${id}`;
    const { page, show, openFile, base, code } = this.options;
    const claim = (session: string) => this.claims.claim(session, id);
    const handle = handler({
      hub,
      page,
      root,
      siteDir: join(dir, "site"),
      show,
      openFile,
      prefix,
      claim,
      code,
      publicHost: () => (this.shared?.space === id ? this.shared.host : undefined),
      usage: this.usage,
    });
    const url = `${base}${prefix}`;
    const port = Number(new URL(base).port);
    writeFileSync(
      noteOf(dir),
      `${JSON.stringify({ url, port, pid: process.pid, workspace: root }, null, 2)}\n`,
    );
    const space = { id, root, hub, handle };
    this.open.set(id, space);
    return space;
  }

  /**
   * Empties the demo's space and replays `seed` there, the companion running
   * (T498): the hub put aside lets its pages go, and they come back to the new one.
   */
  reset(id: string, seed: readonly Command[], actor: Actor): Space | undefined {
    const shared = this.shared;
    if (!shared || shared.space !== id || !isDemo(shared))
      throw new Refused("reset empties the demo alone: start it with sideco serve --demo HOST");
    const root = rootOf(id);
    if (root === undefined) return undefined;
    seedJournal(this.options.dataDir(root), seed, actor);
    this.open.get(id)?.hub.close();
    this.open.delete(id);
    // The sessions it held go with it, as when it closes (T548).
    this.claims.release(id);
    return this.byId(id);
  }

  all(): Space[] {
    return [...this.open.values()];
  }

  /**
   * Closes the space of one project, as an older `sideco stop` asks there: the
   * others stay served. Says whether it was open.
   */
  // ponytail: a page still streaming from the closed hub sees nothing more until it reloads; end its stream once Hub can close
  closeOne(id: string): boolean {
    const space = this.open.get(id);
    if (!space) return false;
    rmSync(noteOf(this.options.dataDir(space.root)), { force: true });
    this.open.delete(id);
    this.claims.release(id);
    if (this.shared?.space === id) this.shared = undefined;
    if (this.open.size === 0) this.options.onEmpty?.();
    return true;
  }

  /** Closes every space, as `sideco stop` asks (T326): the companion stops with the last. */
  closeAll(): void {
    if (this.open.size === 0) this.options.onEmpty?.();
    for (const id of [...this.open.keys()]) this.closeOne(id);
  }

  /** Takes the notes away: an older command line must not find a companion that is gone. */
  close(): void {
    this.usage.flush();
    for (const space of this.open.values()) rmSync(noteOf(this.options.dataDir(space.root)), { force: true });
  }
}

/** A project whose journal another companion, still alive, writes. */
export class Held extends Refused {
  constructor(readonly root: string) {
    super(`another companion holds ${root}; stop it (sideco stop) and ask again`);
  }
}

/** Whether a companion other than this one holds the project whose boards are in `dir`. */
export function heldByAnother(dir: string): boolean {
  return heldElsewhere(noteOf(dir));
}

function heldElsewhere(note: string): boolean {
  if (!existsSync(note)) return false;
  let pid: unknown;
  try {
    pid = (JSON.parse(readFileSync(note, "utf8")) as { pid?: unknown }).pid;
  } catch {
    return false;
  }
  return typeof pid === "number" && pid !== process.pid && alive(pid);
}

const SPACE = /^\/w\/([\w.-]+)(\/.*)?$/;

/** The companion's own routes, and each space's under its prefix. */
export function companion(spaces: Spaces): Handler {
  return async (request, keepOpen) => {
    const url = new URL(request.url);
    const { share } = spaces;
    const named = SPACE.exec(url.pathname);
    const space = named ? { id: named[1] ?? "", rest: named[2] } : undefined;
    const refusal = guard(request, url, share?.host);
    if (refusal) return refusal;
    const barred = await throughShare(request, share, space, spaces.keys);
    if (barred) return "to" in barred ? redirect(barred.to, 302) : refused(barred);
    if (space) return inSpace(spaces, space.id, space.rest, request, keepOpen);
    return own(spaces, request, url);
  };
}

/** The companion's own routes, outside every space. */
function own(spaces: Spaces, request: Request, url: URL): Response | Promise<Response> {
  if (url.pathname === "/health")
    return json({
      ok: true,
      name: "sideco",
      protocol: PROTOCOL,
      pid: process.pid,
      version: VERSION,
      ...staleNote(spaces.code),
    });
  if (url.pathname === "/api/spaces") return json({ spaces: entries(spaces.all(), workspaces()) });
  if (url.pathname === "/api/stop" && request.method === "POST") {
    spaces.closeAll();
    return json({ stopped: true });
  }
  if (url.pathname === "/api/share" && request.method === "POST") return sharing(spaces, request);
  if (url.pathname === "/") return home(spaces, url);
  return json({ error: "not found" }, 404);
}

/** `sideco share`: one space through a public host, or none (T466). */
async function sharing(spaces: Spaces, request: Request): Promise<Response> {
  const share = shareOf(await request.json().catch(() => ({})), (id) => rootOf(id) !== undefined);
  if (share && "error" in share) return refused(share);
  // The door is asked for its keys at once: a team that does not answer is no door (T315).
  if (share && !isDemo(share) && (await spaces.keys(share.team, true)).length === 0)
    return json({ error: `no Access team answers at ${share.team}.cloudflareaccess.com` }, 400);
  spaces.shareWith(share);
  return json({ shared: share ?? null });
}

/** The companion's own address: the one project it serves, else the list of those it knows. */
function home(spaces: Spaces, url: URL): Response {
  const open = spaces.all();
  const only = open.length === 1 ? open[0] : undefined;
  return only ? redirect(`/w/${only.id}/${url.search}`, 302) : lobby(entries(open, workspaces()));
}

/** A request under `/w/<id>`: `rest` is what follows, undefined with no slash after the id. */
async function inSpace(
  spaces: Spaces,
  id: string,
  rest: string | undefined,
  request: Request,
  keepOpen?: () => void,
): Promise<Response> {
  const url = new URL(request.url);
  if (rest === undefined) return redirect(`${url.pathname}/${url.search}`, 308);
  if (rest === "/api/stop" && request.method === "POST") return json({ stopped: spaces.closeOne(id) });
  if (rest === "/api/reset" && request.method === "POST") return resetting(spaces, id, request);
  let space: Space | undefined;
  try {
    space = spaces.byId(id);
  } catch (error) {
    // A journal held elsewhere, or one to mend first (T358): the command line says why.
    if (error instanceof Refused) return json({ error: error.message }, 409);
    throw error;
  }
  return space ? space.handle(request, keepOpen) : refused(unknownSpace(id));
}

/** `sideco reset SEED`: the demo's space made again from its seed (T498); a bad line names its command. */
async function resetting(spaces: Spaces, id: string, request: Request): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as { actor?: unknown; commands?: unknown };
  if (!Array.isArray(body.commands)) return json({ error: "`commands` must be a list" }, 400);
  const actor = body.actor === undefined ? "agent" : ACTORS.find((one) => one === body.actor);
  if (!actor) return json({ error: "`actor` must be human, agent or system" }, 400);
  try {
    const seed = body.commands.map((raw, index) => atCommand(index, () => parseCommand(raw)));
    const space = spaces.reset(id, seed, actor);
    if (!space) return refused(unknownSpace(id));
    const { seq, boards } = space.hub.workspace;
    return json({ seq, boards: boards.length });
  } catch (error) {
    if (error instanceof BatchError) return json({ error: error.message, index: error.index }, 400);
    if (error instanceof Refused) return json({ error: error.message }, 409);
    throw error;
  }
}

const redirect = (location: string, status: number): Response =>
  new Response(null, { status, headers: { location } });

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

const refused = ({ error, status }: Refusal): Response => json({ error }, status);
