/**
 * The demo's reset (T498): `sideco reset SEED` empties the demo's space and
 * replays the seed there, a batch as `sideco apply` reads it, without stopping
 * the companion. The ids come out the same at each reset; the pages that
 * follow it start over; any other space is never emptied.
 */
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initRoot, type Server } from "../../src/cli/client.ts";
import { reset } from "../../src/cli/reset.ts";
import { type Running, start, workspaces } from "../../src/server/start.ts";

const HOST = "demo.sideco.dev";
const SEED = [
  'board new "Ideas" --id ideas --format kanban',
  'add task "Try a card" --lane todo --alias try',
  'note "Drag me to Doing" --on @try',
].join("\n");

const project = (name: string): string =>
  initRoot(join(realpathSync(mkdtempSync(join(tmpdir(), "sideco-reset-"))), name));
let running: Running | undefined;
afterEach(() => running?.stop());

const serverOf = (url: string): Server => ({ url, fetch, links: "go" });

async function workspace(url: string): Promise<{
  seq: number;
  boards: { id: string; elements: { id: string; label: string }[]; notes: unknown[] }[];
}> {
  return (await fetch(`${url}/api/workspace`)).json();
}

async function demo(): Promise<{ url: string; server: Server }> {
  const shop = project("shop");
  running = await start(shop, 0, { demo: HOST });
  const url = `${running.base}/w/${workspaces()[shop]}`;
  return { url, server: serverOf(url) };
}

test("the demo takes the seed back, with the same ids at each reset, and the companion goes on", async () => {
  const { url, server } = await demo();
  expect(await reset(server, SEED)).toBe("the demo is back to its seed: 1 board, seq 4");
  const seeded = await workspace(url);
  expect(seeded.boards[0]?.elements.map((card) => `${card.id} ${card.label}`)).toEqual(["T1 Try a card"]);
  await server.fetch(`${url}/api/commands`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ actor: "human", commands: [{ kind: "remove", board: "ideas", id: "T1" }] }),
  });
  await reset(server, SEED);
  const again = await workspace(url);
  expect(again.seq).toBe(seeded.seq);
  expect(again.boards[0]?.elements.map((card) => card.id)).toEqual(["T1"]);
  expect(again.boards[0]?.notes).toHaveLength(1);
});

/** The run a stream of `url` says it follows, read from its first presence; the stream, still open. */
async function follow(
  url: string,
): Promise<{ run: string; stream: ReadableStreamDefaultReader<Uint8Array> }> {
  const stream = (await fetch(`${url}/api/events`)).body?.getReader();
  if (!stream) throw new Error("no stream");
  let heard = "";
  for (;;) {
    const { value, done } = await stream.read();
    if (done) throw new Error("the stream ended before its presence");
    heard += new TextDecoder().decode(value);
    const run = /"run":"([^"]+)"/.exec(heard)?.[1];
    if (run) return { run, stream };
  }
}

test("a page that follows the demo hears its stream end, and meets another run when it comes back", async () => {
  const { url, server } = await demo();
  const before = await follow(url);
  await reset(server, SEED);
  // The stream of the hub put aside ends: the browser comes back, to the new one.
  let ended = false;
  for (let i = 0; i < 20 && !ended; i++) ended = (await before.stream.read()).done;
  expect(ended).toBe(true);
  const after = await follow(url);
  expect(after.run).not.toBe(before.run);
  await after.stream.cancel();
});

test("a seed with a bad line leaves the demo as it was, and names the line", async () => {
  const { url, server } = await demo();
  await reset(server, SEED);
  const seeded = await workspace(url);
  await expect(reset(server, `${SEED}\nmove T9 --lane done`)).rejects.toThrow("command 4");
  expect(await workspace(url)).toEqual(seeded);
});

test("only the demo is ever emptied", async () => {
  const shop = project("shop");
  running = await start(shop, 0);
  const url = `${running.base}/w/${workspaces()[shop]}`;
  await expect(reset(serverOf(url), SEED)).rejects.toThrow(
    "reset empties the demo alone: start it with sideco serve --demo HOST",
  );
});

test("the reset stays on this machine", async () => {
  const { url } = await demo();
  const path = new URL(url).pathname;
  const remote = await fetch(`${running?.base}${path}/api/reset`, {
    method: "POST",
    headers: {
      host: HOST,
      origin: `https://${HOST}`,
      "content-type": "application/json",
      "cf-connecting-ip": "203.0.113.7",
    },
    body: JSON.stringify({ actor: "agent", commands: [] }),
  });
  expect(remote.status).toBe(403);
});

test("the seed the repository keeps for the demo goes through the reset whole (T499)", async () => {
  const { url, server } = await demo();
  const seed = readFileSync(join(import.meta.dir, "../../demo/seed.sideco"), "utf8");
  expect(await reset(server, seed)).toStartWith("the demo is back to its seed: 9 boards");
  expect((await workspace(url)).boards.map((board) => board.id)).toEqual([
    "coffee-events",
    "coffee-context",
    "coffee-containers",
    "coffee-flow",
    "coffee-map",
    "coffee-work",
    "coffee-retro",
    "coffee-next",
    "coffee-classes",
  ]);
});

test("the sessions the demo held are let go at its reset, free to speak for another project (T548)", async () => {
  const { url, server } = await demo();
  const other = project("other");
  const otherUrl = `${running?.base}/w/${workspaces()[other]}`;
  const write = (at: string) =>
    fetch(`${at}/api/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        actor: "agent",
        session: "s-held",
        commands: [{ kind: "create-board", board: `b${Date.now()}`, title: "B", format: "kanban" }],
      }),
    });
  expect((await write(url)).status).toBe(200);
  expect((await write(otherUrl)).status).not.toBe(200);
  await reset(server, SEED);
  expect((await write(otherUrl)).status).toBe(200);
});
