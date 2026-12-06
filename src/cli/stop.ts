/**
 * `sideco stop` and `sideco close`: the companion stops, or one project closes.
 * Their journals stay, and the next command starts the companion again.
 */
import { readFileSync } from "node:fs";
import { companionNote, readNote, serverNote } from "../server/start.ts";
import { ClientError, type Fetch, findCompanion, findServer } from "./client.ts";

/**
 * Stops the companion of `root` and returns its address; undefined when none
 * runs. The companion stops whichever projects it serves (T326): their journals
 * stay, and the next command starts it again.
 */
export async function stopServer(root: string, fetcher: Fetch = fetch): Promise<string | undefined> {
  const server = await findServer(root, undefined, fetcher);
  if (!server) return undefined;
  if (/\/w\/[^/]+$/.test(server.url)) await stopCompanion(new URL(server.url).origin, fetcher);
  else {
    const pid = (JSON.parse(readFileSync(serverNote(root), "utf8")) as { pid?: unknown }).pid;
    if (typeof pid !== "number")
      throw new ClientError(`${serverNote(root)} does not name the companion's process`);
    process.kill(pid, "SIGTERM");
  }
  const running = async () => (await findServer(root, 200, fetcher)) || (await findCompanion(fetcher, 200));
  for (let attempt = 0; attempt < 30 && (await running()); attempt++) await Bun.sleep(50);
  return server.url;
}

/**
 * Closes the project of `root` alone (T326): the companion goes on serving the
 * others, and stops with the last. Returns its address; undefined when none runs.
 */
export async function closeProject(root: string, fetcher: Fetch = fetch): Promise<string | undefined> {
  const server = await findServer(root, undefined, fetcher);
  if (!server || !/\/w\/[^/]+$/.test(server.url)) return server && stopServer(root, fetcher);
  await fetcher(`${server.url}/api/stop`, {
    method: "POST",
    headers: { "content-type": "application/json" },
  });
  for (let attempt = 0; attempt < 30 && (await findServer(root, 200, fetcher)); attempt++)
    await Bun.sleep(50);
  return server.url;
}

/** Asks the companion to stop; one too old to know how is ended by its process. */
async function stopCompanion(base: string, fetcher: Fetch): Promise<void> {
  const asked = await fetcher(`${base}/api/stop`, {
    method: "POST",
    headers: { "content-type": "application/json" },
  });
  if (asked.ok) return;
  const pid = readNote(companionNote())?.pid;
  if (typeof pid !== "number")
    throw new ClientError(`${companionNote()} does not name the companion's process`);
  process.kill(pid, "SIGTERM");
}
