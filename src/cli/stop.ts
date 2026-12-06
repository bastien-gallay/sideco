/**
 * `sideco stop` and `sideco close`: the companion stops, or one project closes.
 * Their journals stay, and the next command starts the companion again.
 */
import { alive, companionNote, readNote, serverNote, workspaces } from "../server/start.ts";
import { ClientError, type Fetch, findCompanion, findServer } from "./client.ts";

const STOP = { method: "POST", headers: { "content-type": "application/json" } };

/** A companion whose live process left a note in a project it holds. */
interface Holder {
  url: string;
  pid: number;
}

/**
 * Stops the companion of `root`, and any other that holds a project though the
 * home's note names another (T494). Returns the address of the first stopped;
 * undefined when none runs. A companion stops whichever projects it serves
 * (T326): their journals stay, and the next command starts it again.
 */
export async function stopServer(root: string, fetcher: Fetch = fetch): Promise<string | undefined> {
  const server = await findServer(root, undefined, fetcher);
  if (server) await stopServerOf(root, server.url, fetcher);
  const own = server && new URL(server.url).origin;
  const stopped: Holder[] = [];
  for (const held of holders())
    if (new URL(held.url).origin !== own && (await stopStray(held, fetcher))) stopped.push(held);
  const running = async () =>
    (await findServer(root, 200, fetcher)) ||
    (await findCompanion(fetcher, 200)) ||
    stopped.some((held) => alive(held.pid));
  for (let attempt = 0; attempt < 30 && (await running()); attempt++) await Bun.sleep(50);
  return server?.url ?? stopped[0]?.url;
}

async function stopServerOf(root: string, url: string, fetcher: Fetch): Promise<void> {
  if (/\/w\/[^/]+$/.test(url)) return stopCompanion(new URL(url).origin, fetcher);
  const pid = readNote(serverNote(root))?.pid;
  if (typeof pid !== "number")
    throw new ClientError(`${serverNote(root)} does not name the companion's process`);
  process.kill(pid, "SIGTERM");
}

/** The companions, one per address, whose live process left a note in a project it holds. */
function holders(): Holder[] {
  const found = new Map<string, Holder>();
  for (const root of Object.keys(workspaces())) {
    const { url, pid } = readNote(serverNote(root)) ?? {};
    if (typeof url !== "string" || typeof pid !== "number" || !alive(pid)) continue;
    const origin = new URL(url).origin;
    if (!found.has(origin)) found.set(origin, { url, pid });
  }
  return [...found.values()];
}

/**
 * Stops a companion found by its note in a project; says whether it did. Only
 * a companion whose address answers as Sideco with the note's own process is
 * stopped: a note left long ago, or by a page built in memory, may name the
 * address of another companion, or a pid the system gave to another program.
 */
async function stopStray(held: Holder, fetcher: Fetch): Promise<boolean> {
  const origin = new URL(held.url).origin;
  const ask = (path: string, init: RequestInit = {}) =>
    fetcher(`${origin}${path}`, { ...init, signal: AbortSignal.timeout(1000) }).catch(() => undefined);
  const health = (await (await ask("/health"))?.json().catch(() => undefined)) as
    | { name?: string; pid?: unknown }
    | undefined;
  if (health?.name !== "sideco" || health.pid !== held.pid) return false;
  if (!(await ask("/api/stop", STOP))?.ok) process.kill(held.pid, "SIGTERM");
  return true;
}

/**
 * Closes the project of `root` alone (T326): the companion goes on serving the
 * others, and stops with the last. Returns its address; undefined when none runs.
 */
export async function closeProject(root: string, fetcher: Fetch = fetch): Promise<string | undefined> {
  const server = await findServer(root, undefined, fetcher);
  if (!server || !/\/w\/[^/]+$/.test(server.url)) return server && stopServer(root, fetcher);
  await fetcher(`${server.url}/api/stop`, STOP);
  for (let attempt = 0; attempt < 30 && (await findServer(root, 200, fetcher)); attempt++)
    await Bun.sleep(50);
  return server.url;
}

/** Asks the companion to stop; one too old to know how is ended by its process. */
async function stopCompanion(base: string, fetcher: Fetch): Promise<void> {
  const asked = await fetcher(`${base}/api/stop`, STOP);
  if (asked.ok) return;
  const pid = readNote(companionNote())?.pid;
  if (typeof pid !== "number")
    throw new ClientError(`${companionNote()} does not name the companion's process`);
  process.kill(pid, "SIGTERM");
}
