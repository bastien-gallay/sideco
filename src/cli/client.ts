/**
 * How the CLI and the hooks reach the companion: find the workspace, find its
 * server, check it is the right one, talk JSON to it.
 */
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Links } from "../domain/links.ts";
import type { Workspace } from "../domain/workspace.ts";
import { selfCommand } from "../self.ts";
import {
  companionNote,
  dataDir,
  idOf,
  kept,
  PROTOCOL,
  readNote,
  real,
  register,
  serverNote,
} from "../server/where.ts";

export { Refused } from "../server/where.ts";

export class ClientError extends Error {
  override name = "ClientError";
}

/** The shell is kept away from the loopback, as a sandbox does: the way out is the same each time. */
export class Blocked extends ClientError {
  constructor(what: string) {
    super(`this shell may not ${what}. Run this command outside the sandbox.`);
  }
}

/** Whether this process may listen on a local port. Port 0 is never taken, so a refusal is a ban. */
export function mayListen(): boolean {
  try {
    Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response() }).stop(true);
    return true;
  } catch {
    return false;
  }
}

/**
 * The nearest directory at or above `from` that keeps boards, in its own
 * `.sideco/` or at home under its id, by its real path: a workspace reached
 * through a symlink is the same workspace. The `.sideco/` that is the home of
 * Sideco makes no project of the folder that holds it (T573). A git
 * worktree placed outside its clone has none above it: it shares the boards of
 * the clone, found through the git directory they have in common.
 */
export function findRoot(from: string): string | undefined {
  let dir = real(from);
  for (;;) {
    if (kept(dir)) return realpathSync(dir);
    const parent = dirname(dir);
    if (parent === dir) return cloneRoot(from);
    dir = parent;
  }
}

/** The clone a worktree belongs to, when that clone holds boards. */
function cloneRoot(from: string): string | undefined {
  const clone = existsSync(from) ? gitClone(from) : undefined;
  return clone !== undefined && kept(clone) ? clone : undefined;
}

/** The real path of the clone `dir` belongs to, through the git directory its worktrees share. Without git, none. */
function gitClone(dir: string): string | undefined {
  const common = gitCommonDir(dir);
  return common?.endsWith("/.git") ? realpathSync(dirname(common)) : undefined;
}

function gitCommonDir(cwd: string): string | undefined {
  try {
    const asked = Bun.spawnSync(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"], {
      cwd,
      stderr: "ignore",
    });
    return asked.success ? asked.stdout.toString().trim() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Creates the workspace and returns its real path. A project that holds a
 * `.sideco/` keeps its boards there, yours to commit, session traces left out;
 * any other is registered under the home of Sideco, by the clone it belongs to.
 */
export function initRoot(given: string): string {
  mkdirSync(given, { recursive: true });
  const found = realpathSync(given);
  if (!kept(found)) {
    const root = gitClone(found) ?? found;
    register(root);
    return root;
  }
  if (dataDir(found).startsWith(found)) keepTracesOut(dataDir(found));
  return found;
}

/** Leaves the traces of the sessions out of the boards a project commits, in `dir`, its `.sideco/`. */
export function keepTracesOut(dir: string): void {
  const ignore = join(dir, ".gitignore");
  if (!existsSync(ignore))
    writeFileSync(
      ignore,
      "# Prompts and commands of your sessions stay on this machine.\nsessions.jsonl\nserver.json\nsite/\n",
    );
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** A companion to talk to. `fetch` is a field so tests can reach a handler with no socket. */
export interface Server {
  url: string;
  fetch: Fetch;
  /** The links it serves: a companion started before /go/ links serves only the page's own (T393). */
  links: Links;
}

/**
 * The running server for `root`, verified to speak for that workspace; undefined
 * when none answers. Throws `Blocked` when the system forbids the connection.
 */
export async function findServer(
  root: string,
  timeoutMs = 400,
  fetcher: Fetch = fetch,
): Promise<Server | undefined> {
  const note = serverNote(root);
  if (!existsSync(note)) return undefined;
  let url: unknown;
  try {
    url = (JSON.parse(readFileSync(note, "utf8")) as { url?: unknown }).url;
  } catch {
    return undefined;
  }
  if (typeof url !== "string") return undefined;
  try {
    const response = await fetcher(`${url}/health`, { signal: AbortSignal.timeout(timeoutMs) });
    const health = (await response.json()) as { name?: string; workspace?: string; links?: string };
    if (health.name !== "sideco" || health.workspace !== root) return undefined;
    return { url, fetch: fetcher, links: health.links === "go" ? "go" : "hash" };
  } catch (error) {
    if ((error as { code?: unknown }).code === "EPERM")
      throw new Blocked(`connect to the companion at ${url} (EPERM): a sandbox blocks local connections`);
    return undefined;
  }
}

/**
 * The companion that runs on this machine, whichever projects it serves;
 * undefined when none answers. One that speaks another protocol is refused:
 * a command line and a companion of different versions would misread each other.
 */
export async function findCompanion(fetcher: Fetch = fetch, timeoutMs = 400): Promise<string | undefined> {
  const url = readNote(companionNote())?.url;
  if (typeof url !== "string") return undefined;
  let health: { name?: string; protocol?: unknown; pid?: unknown };
  try {
    health = (await (
      await fetcher(`${url}/health`, { signal: AbortSignal.timeout(timeoutMs) })
    ).json()) as typeof health;
  } catch {
    return undefined;
  }
  if (health.name !== "sideco") return undefined;
  if (health.protocol !== PROTOCOL)
    throw new ClientError(
      `the companion at ${url} speaks protocol ${String(health.protocol)}, this command line ${PROTOCOL}: ` +
        `stop it (kill ${String(health.pid)}) and run the command again`,
    );
  return url;
}

/** The server of `root`: its own, or the companion that runs asked to open it; undefined when none runs. */
async function served(root: string, fetcher: Fetch): Promise<Server | undefined> {
  const running = await findServer(root, undefined, fetcher);
  if (running) return running;
  const companion = await findCompanion(fetcher);
  if (!companion) return undefined;
  const opened = await fetcher(`${companion}/w/${idOf(root)}/health`, { signal: AbortSignal.timeout(2000) });
  if (opened.status === 409) throw new ClientError(((await opened.json()) as { error: string }).error);
  return findServer(root, undefined, fetcher);
}

/** The running server, started in the background first if none answers. */
export async function ensureServer(
  root: string,
  fetcher: Fetch = fetch,
  canListen: () => boolean = mayListen,
): Promise<Server> {
  const running = await served(root, fetcher);
  if (running) return running;
  if (!canListen()) throw new Blocked("start the companion: a sandbox blocks local ports");
  const child = Bun.spawn(selfCommand(["serve", "--root", root]), {
    stdio: ["ignore", "ignore", "ignore"],
    cwd: root,
  });
  child.unref();
  let checked = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    await Bun.sleep(100);
    const server = await served(root, fetcher);
    if (server) return server;
    // Gone already: a journal it cannot read says why at once, naming the line (T358). Else it may only have
    // lost a race to another one starting (T494): that one is waited for, and asked for this project.
    if (!checked && child.exitCode !== null) {
      checked = true;
      // Rare, and the server's to say: loaded only then, not by every command that finds its companion (T571).
      const { checkJournal } = await import("../server/start.ts");
      checkJournal(root);
    }
  }
  throw new ClientError("the companion did not start; run `sideco serve` to see why");
}

export interface Posted {
  seq: number;
  minted: (string | null)[];
  /** A card changed while the human writes on it in the page (T449). */
  warnings?: string[];
}

/** Where this process's commands come from, for the usage journal (T576): the command line, unless a hook runs. */
let sender: "cli" | "hook" = "cli";
export const sendAsHook = (): void => {
  sender = "hook";
};

export async function post(
  server: Server,
  actor: string,
  session: string | undefined,
  commands: unknown[],
  timeoutMs = 5000,
  /** The commands are one gesture, board by board: one undo takes them back together. */
  together = false,
): Promise<Posted> {
  const response = await server.fetch(`${server.url}/api/commands`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ actor, from: sender, session, commands, ...(together ? { together } : {}) }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = await answer<Posted & { error?: string; index?: number }>(response);
  if (!response.ok) {
    const where = commands.length > 1 && body.index !== undefined ? `command ${body.index + 1}: ` : "";
    throw new ClientError(`${where}${body.error ?? `HTTP ${response.status}`}`);
  }
  for (const warning of body.warnings ?? []) console.error(`warning: ${warning}`);
  return body;
}

/** Asks the companion to show its page: it may run outside the sandbox that holds this shell. */
export async function showPage(server: Server, timeoutMs = 4000): Promise<boolean> {
  try {
    const response = await server.fetch(`${server.url}/api/open`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(timeoutMs),
    });
    return response.ok && (await answer<{ opened?: boolean }>(response)).opened === true;
  } catch {
    return false;
  }
}

export async function get<T>(server: Server, path: string, timeoutMs = 5000): Promise<T> {
  const response = await server.fetch(`${server.url}${path}`, {
    signal: timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : undefined,
  });
  const body = await answer<T & { error?: string }>(response);
  if (!response.ok) throw new ClientError(body.error ?? `HTTP ${response.status}`);
  return body;
}

/**
 * The longest one request stays open. The runtime gives up on a request left
 * silent for too long (a TimeoutError at 360 s, measured with Bun 1.4.4), so a
 * longer wait is made of several of these.
 */
export const WAIT_LEG_MS = 4 * 60 * 1000;

export interface Waited {
  outcome: string;
  text: string;
}

/** Once parked, a companion out of reach is asked for again after this pause, for as long as the listening lasts. */
export const RETRY_PAUSE_MS = 15_000;

/** How a listening is done: how it rests, what it says, where it finds the companion again, whether it asks again at first. */
export interface Listening {
  rest?: (ms: number) => Promise<unknown>;
  /** A clock that never goes back: the time a lost poll was open is counted by it. */
  now?: () => number;
  /** Called once each time the companion goes out of reach. */
  onLost?: () => void;
  /** The companion as it runs now, if it answers: started again, it may be at another address. */
  relocate?: () => Promise<Server | undefined>;
  /**
   * A first poll that fails is asked again, as once parked: a wake started in the few seconds a
   * sleeping machine wakes for spends that poll asleep, and died of it (T568). Else it throws.
   */
  retryFirst?: boolean;
}

/** Longer than a leg by this much, a poll is taken as lost: a companion that holds it and never answers. */
const LEG_GRACE_MS = 30_000;

/**
 * Listens for the human's hand-over for up to `totalMs`, one long poll after
 * another. Ends early on any answer but "timeout": the turn was passed, or the
 * session moved on. It never asks for a page: another session may hand over
 * too, and a page may come later, its tab asleep with the machine (T568).
 *
 * Once parked, the listening outlives
 * what comes and goes: a page that reloads, a companion that restarts, however
 * long it takes (T547): a listening that gave up unseen left the page sending
 * to nobody.
 */
export async function listen(
  server: Server,
  session: string,
  totalMs: number,
  options: Listening = {},
): Promise<Waited> {
  const { now = () => performance.now(), onLost, retryFirst = false } = options;
  const who = `session=${encodeURIComponent(session)}`;
  let left = Math.max(0, Math.round(totalMs));
  let parked = false;
  let lost = false;
  for (;;) {
    const leg = Math.min(left, WAIT_LEG_MS);
    const query = `${who}&timeout=${leg}`;
    const asked = now();
    const waited = await heard(server, query, leg + LEG_GRACE_MS, parked || retryFirst);
    if (waited) {
      parked = true;
      lost = false;
      left -= leg;
      if (waited.outcome !== "timeout" || left <= 0) return waited;
      continue;
    }
    // A poll cut short by the companion's going: the time it was open is spent.
    left -= Math.max(0, Math.round(now() - asked));
    if (!lost) onLost?.();
    lost = true;
    if (left <= 0) return { outcome: "timeout", text: "" };
    ({ server, left } = await comeBack(server, left, options));
  }
}

/** A pause after a lost poll, then the companion asked for where it runs now, else where it ran. */
async function comeBack(
  server: Server,
  left: number,
  { rest = (ms) => Bun.sleep(ms), relocate }: Listening,
): Promise<{ server: Server; left: number }> {
  const pause = Math.min(RETRY_PAUSE_MS, left);
  await rest(pause);
  return { server: (await relocate?.().catch(() => undefined)) ?? server, left: left - pause };
}

/**
 * One long poll: undefined when a companion once parked with does not answer it, out of reach or answering an
 * error, as an old one still holding the space during a restart does (409). Not parked yet, it throws: there is
 * nothing to listen to, unless `patient` says to ask again.
 */
async function heard(
  server: Server,
  query: string,
  timeoutMs: number,
  patient: boolean,
): Promise<Waited | undefined> {
  try {
    return await get<Waited>(server, `/api/wait?${query}`, timeoutMs);
  } catch (error) {
    if (!patient) throw error;
    return undefined;
  }
}

/** The body of a companion's answer; one that is not JSON says so. */
export async function answer<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    throw new ClientError(
      `the companion at ${response.url || "this address"} did not answer in JSON (HTTP ${response.status}); is another program on its port?`,
    );
  }
}

export function getWorkspace(server: Server): Promise<Workspace> {
  return get<Workspace>(server, "/api/workspace");
}
