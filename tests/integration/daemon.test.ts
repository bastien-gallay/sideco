import { afterEach, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findServer, initRoot } from "../../src/cli/client.ts";
import { closeProject, stopServer } from "../../src/cli/stop.ts";
import {
  dataDir,
  Elsewhere,
  homeDir,
  PROTOCOL,
  type Running,
  start,
  workspaces,
} from "../../src/server/start.ts";

const project = (name: string): string =>
  initRoot(join(realpathSync(mkdtempSync(join(tmpdir(), "sideco-daemon-"))), name));
const host = (url: string) => ({ host: new URL(url).host });
let running: Running | undefined;
afterEach(() => running?.stop());

test("one companion serves each project under /w/<id>/, each with its own journal", async () => {
  const shop = project("shop");
  const blog = project("blog");
  running = await start(shop, 0);
  const base = running.base;
  expect(running.url).toBe(`${base}/w/${workspaces()[shop]}`);
  const blogUrl = `${base}/w/${workspaces()[blog]}`;
  for (const [url, title] of [
    [running.url, "Shop"],
    [blogUrl, "Blog"],
  ] as const) {
    const posted = await fetch(`${url}/api/commands`, {
      method: "POST",
      headers: { ...host(base), "content-type": "application/json" },
      body: JSON.stringify({
        actor: "agent",
        commands: [{ kind: "create-board", board: "b", title, format: "kanban" }],
      }),
    });
    expect(posted.status).toBe(200);
  }
  expect(readFileSync(join(dataDir(shop), "boards.jsonl"), "utf8")).toContain('"Shop"');
  expect(readFileSync(join(dataDir(blog), "boards.jsonl"), "utf8")).toContain('"Blog"');
  expect(readFileSync(join(dataDir(shop), "boards.jsonl"), "utf8")).not.toContain('"Blog"');
});

test("the companion says it is Sideco and which protocol it speaks; a project answers for itself", async () => {
  const shop = project("shop");
  running = await start(shop, 0);
  expect(await (await fetch(`${running.base}/health`)).json()).toMatchObject({
    name: "sideco",
    protocol: PROTOCOL,
  });
  expect(await (await fetch(`${running.url}/health`)).json()).toMatchObject({
    name: "sideco",
    workspace: shop,
  });
  expect((await fetch(`${running.base}/w/nobody-000000/health`)).status).toBe(404);
});

test("a project opened by the companion leaves a note there, so an older command line finds it", async () => {
  const shop = project("shop");
  const blog = project("blog");
  running = await start(shop, 0);
  expect(existsSync(join(dataDir(blog), "server.json"))).toBe(false);
  await fetch(`${running.base}/w/${workspaces()[blog]}/health`);
  expect(JSON.parse(readFileSync(join(dataDir(blog), "server.json"), "utf8")).url).toBe(
    `${running.base}/w/${workspaces()[blog]}`,
  );
  expect((await findServer(blog))?.url).toBe(`${running.base}/w/${workspaces()[blog]}`);
  running.stop();
  running = undefined;
  expect(existsSync(join(dataDir(blog), "server.json"))).toBe(false);
});

test("a project another companion still holds is refused, so a journal never has two writers", async () => {
  const shop = project("shop");
  const held = project("held");
  mkdirSync(dataDir(held), { recursive: true });
  writeFileSync(
    join(dataDir(held), "server.json"),
    JSON.stringify({ url: "http://127.0.0.1:1", pid: process.ppid }),
  );
  running = await start(shop, 0);
  expect((await fetch(`${running.base}/w/${workspaces()[held]}/health`)).status).toBe(409);
});

test("the page of a project is served under its address, with a slash so its own requests stay inside", async () => {
  const shop = project("shop");
  running = await start(shop, 0);
  const bare = await fetch(running.url, { redirect: "manual" });
  expect(bare.status).toBe(308);
  expect(bare.headers.get("location")).toBe(`${new URL(running.url).pathname}/`);
  expect((await fetch(`${running.url}/`)).headers.get("content-type")).toContain("text/html");
});

test("the companion's own address leads to the one project it serves, or lists them", async () => {
  const shop = project("shop");
  running = await start(shop, 0);
  const one = await fetch(`${running.base}/`, { redirect: "manual" });
  expect(one.headers.get("location")).toBe(`/w/${workspaces()[shop]}/`);
  const blog = project("blog");
  await fetch(`${running.base}/w/${workspaces()[blog]}/health`);
  const list = await (await fetch(`${running.base}/`)).text();
  expect(list).toContain(`href="/w/${workspaces()[shop]}/"`);
  expect(list).toContain(`href="/w/${workspaces()[blog]}/"`);
  expect(list).toContain(blog);
});

test("the companion lists every project it knows, the boards of those open, for the page's selector (T313)", async () => {
  const shop = project("shop");
  const blog = project("blog");
  running = await start(shop, 0);
  await fetch(`${running.url}/api/commands`, {
    method: "POST",
    headers: { ...host(running.base), "content-type": "application/json" },
    body: JSON.stringify({
      actor: "agent",
      commands: [{ kind: "create-board", board: "backlog", title: "Backlog", format: "kanban" }],
    }),
  });
  const { spaces } = (await (await fetch(`${running.base}/api/spaces`)).json()) as {
    spaces: { id: string; root: string; open: boolean; boards: string[] }[];
  };
  expect(spaces[0]).toEqual({ id: workspaces()[shop] ?? "", root: shop, open: true, boards: ["backlog"] });
  expect(spaces.find((s) => s.root === blog)).toMatchObject({
    id: workspaces()[blog],
    open: false,
    boards: [],
  });
});

test("the list of projects keeps an old card link and follows it to the one project holding its board (T313)", async () => {
  const shop = project("shop");
  const blog = project("blog");
  running = await start(shop, 0);
  await fetch(`${running.base}/w/${workspaces()[blog]}/health`);
  const list = await (await fetch(`${running.base}/`)).text();
  expect(list).toContain("location.replace");
  expect(list).toContain("location.hash");
});

test("`sideco stop` stops the companion, whichever projects it serves (T326)", async () => {
  const shop = project("shop");
  const blog = project("blog");
  running = await start(shop, 0);
  const base = running.base;
  await fetch(`${base}/w/${workspaces()[blog]}/health`);
  expect(await stopServer(blog)).toBe(`${base}/w/${workspaces()[blog]}`);
  await expect(fetch(`${base}/health`)).rejects.toThrow();
  expect(existsSync(join(dataDir(shop), "server.json"))).toBe(false);
  running = undefined;
});

test("`sideco stop` stops a companion that holds a project, though the home's note names another (T494)", async () => {
  const shop = project("shop");
  const blog = project("blog");
  running = await start(shop, 0);
  const base = running.base;
  writeFileSync(
    join(homeDir(), "server.json"),
    JSON.stringify({ url: "http://127.0.0.1:1", port: 1, pid: 1 }),
  );
  expect(await stopServer(blog)).toBe(`${base}/w/${workspaces()[shop]}`);
  await expect(fetch(`${base}/health`)).rejects.toThrow();
  running = undefined;
});

test("`sideco stop` leaves a companion alone whose address a note names with another process (T494)", async () => {
  const shop = project("shop");
  const ghost = project("ghost");
  running = await start(shop, 0);
  // A note as a page built in memory leaves: the address of a real companion, the pid of another live process.
  mkdirSync(dataDir(ghost), { recursive: true });
  writeFileSync(join(dataDir(ghost), "server.json"), JSON.stringify({ url: running.url, pid: process.ppid }));
  writeFileSync(
    join(homeDir(), "server.json"),
    JSON.stringify({ url: "http://127.0.0.1:1", port: 1, pid: 1 }),
  );
  rmSync(join(dataDir(shop), "server.json"));
  expect(await stopServer(project("blog"))).toBeUndefined();
  expect((await fetch(`${running.base}/health`)).status).toBe(200);
});

test("a companion starts only where none runs or starts: the lock is taken before it listens (T494)", async () => {
  const shop = project("shop");
  const lock = join(homeDir(), "companion.lock");
  writeFileSync(lock, `${process.ppid}\n`);
  await expect(start(shop, 0)).rejects.toBeInstanceOf(Elsewhere);
  writeFileSync(lock, "999999999\n");
  running = await start(shop, 0);
  expect(readFileSync(lock, "utf8").trim()).toBe(String(process.pid));
  running.stop();
  running = undefined;
  expect(existsSync(lock)).toBe(false);
});

test("`sideco close` closes one project; the companion goes on with the others (T326)", async () => {
  const shop = project("shop");
  const blog = project("blog");
  running = await start(shop, 0);
  await fetch(`${running.base}/w/${workspaces()[blog]}/health`);
  expect(await closeProject(blog)).toBe(`${running.base}/w/${workspaces()[blog]}`);
  expect(await findServer(blog)).toBeUndefined();
  expect((await fetch(`${running.url}/health`)).status).toBe(200);
});

test("a session is bound to the project it first spoke to; another project refuses it (T314)", async () => {
  const shop = project("shop");
  const blog = project("blog");
  running = await start(shop, 0);
  const blogUrl = `${running.base}/w/${workspaces()[blog]}`;
  const say = (url: string, session: string) =>
    fetch(`${url}/api/commands`, {
      method: "POST",
      headers: { ...host(url), "content-type": "application/json" },
      body: JSON.stringify({ actor: "agent", session, commands: [{ kind: "turn-end" }] }),
    });
  expect((await say(running.url, "s-shop")).status).toBe(200);
  const refused = await say(blogUrl, "s-shop");
  expect(refused.status).toBe(403);
  expect(((await refused.json()) as { error: string }).error).toContain("s-shop");
  expect((await fetch(`${blogUrl}/api/changes?session=s-shop`, { headers: host(blogUrl) })).status).toBe(403);
  expect((await say(blogUrl, "s-blog")).status).toBe(200);
  expect((await fetch(`${blogUrl}/api/changes?session=cli`)).status).toBe(200);
  expect((await fetch(`${running.url}/api/changes?session=cli`)).status).toBe(200);
});

test("a closed project lets its sessions go, so they may speak to another (T314)", async () => {
  const shop = project("shop");
  const blog = project("blog");
  running = await start(shop, 0);
  const blogUrl = `${running.base}/w/${workspaces()[blog]}`;
  expect((await fetch(`${blogUrl}/api/changes?session=s1`)).status).toBe(200);
  await closeProject(blog);
  expect((await fetch(`${running.url}/api/changes?session=s1`)).status).toBe(200);
});

test("a project whose journal holds a git conflict is refused with the line to mend (T358)", async () => {
  const shop = project("shop");
  const torn = project("torn");
  mkdirSync(dataDir(torn), { recursive: true });
  writeFileSync(join(dataDir(torn), "boards.jsonl"), "<<<<<<< HEAD\n=======\n>>>>>>> bob\n");
  running = await start(shop, 0);
  const refused = await fetch(`${running.base}/w/${workspaces()[torn]}/health`);
  expect(refused.status).toBe(409);
  expect(((await refused.json()) as { error: string }).error).toBe(
    `${join(dataDir(torn), "boards.jsonl")}:1 holds a git conflict marker; keep one side of the conflict, then start again`,
  );
});
