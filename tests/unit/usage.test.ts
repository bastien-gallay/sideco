import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { COMMAND_KINDS } from "../../src/domain/usage-names.ts";
import { handler } from "../../src/server/http.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { USAGE_NAMES, Usage } from "../../src/server/usage.ts";

let home: string;
let clock: Date;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "sideco-usage-"));
  clock = new Date("2026-12-10T09:12:03.120Z");
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

const usage = () => new Usage(home, () => clock);
const turnOn = () => {
  mkdirSync(join(home, "usage"), { recursive: true });
  writeFileSync(join(home, "usage", "on"), "");
};
const lines = (): Record<string, unknown>[] =>
  readFileSync(join(home, "usage", "2026-12.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));

describe("the usage journal (T576)", () => {
  test("off, nothing is written, not even its folder (D55 b)", () => {
    const u = usage();
    u.note([{ surface: "page", name: "move", via: "drag", outcome: "ok" }]);
    u.count("hook", "tool-start");
    u.flush();
    expect(existsSync(join(home, "usage"))).toBe(false);
  });

  test("a line has its fixed keys and no other: a title passed along does not enter (D55 a)", () => {
    turnOn();
    const gesture = {
      surface: "page",
      name: "rename",
      via: "key",
      format: "kanban",
      outcome: "ok",
      title: "Secret",
    };
    usage().note([gesture] as Parameters<Usage["note"]>[0]);
    expect(lines()).toEqual([
      {
        ts: "2026-12-10T09:12:03.120Z",
        surface: "page",
        name: "rename",
        via: "key",
        format: "kanban",
        outcome: "ok",
      },
    ]);
    expect(readFileSync(join(home, "usage", "2026-12.jsonl"), "utf8")).not.toContain("Secret");
  });

  test("a name, a via or a format that is none of ours is not written as given", () => {
    turnOn();
    const u = usage();
    u.note([{ surface: "cli", name: "Ma carte secrète", outcome: "ok" }]);
    u.note([
      {
        surface: "page",
        name: "move",
        via: "a phrase",
        format: "the board of Acme",
        outcome: "refused",
      },
    ]);
    expect(lines()).toEqual([
      { ts: "2026-12-10T09:12:03.120Z", surface: "page", name: "move", outcome: "refused" },
    ]);
  });

  test("hooks are counted by day and name, written at a flush or within the hour", () => {
    turnOn();
    const u = usage();
    u.count("hook", "tool-start");
    u.count("hook", "tool-start", 2);
    u.count("hook", "Mon prompt");
    expect(existsSync(join(home, "usage", "2026-12.jsonl"))).toBe(false);
    clock = new Date("2026-12-10T10:13:00Z");
    u.count("page", "page.find");
    expect(lines()).toEqual([
      { day: "2026-12-10", surface: "hook", name: "tool-start", n: 3 },
      { day: "2026-12-10", surface: "page", name: "page.find", n: 1 },
    ]);
  });

  test("turned off, the counts held are dropped, not written at the stop (T576)", () => {
    turnOn();
    const u = usage();
    u.count("hook", "tool-start");
    rmSync(join(home, "usage", "on"));
    clock = new Date("2026-12-10T09:20:00Z");
    u.flush();
    expect(existsSync(join(home, "usage", "2026-12.jsonl"))).toBe(false);
  });

  test("a day's counts go to that day's month, though written in the next", () => {
    turnOn();
    clock = new Date("2026-11-30T23:30:00Z");
    const u = usage();
    u.count("hook", "tool-start");
    clock = new Date("2026-12-01T00:20:00Z");
    u.flush();
    expect(readdirSync(join(home, "usage")).sort()).toEqual(["2026-11.jsonl", "on"]);
  });

  test("one file a month", () => {
    turnOn();
    const u = usage();
    u.note([{ surface: "cli", name: "add", outcome: "ok" }]);
    clock = new Date("2027-01-02T08:00:00Z");
    u.note([{ surface: "cli", name: "add", outcome: "ok" }]);
    expect(readdirSync(join(home, "usage")).sort()).toEqual(["2026-12.jsonl", "2027-01.jsonl", "on"]);
  });

  test("the names: every command, the page's keys, each MCP action, and no text", () => {
    for (const kind of COMMAND_KINDS) expect(USAGE_NAMES.has(kind)).toBe(true);
    expect(USAGE_NAMES.has("page.find")).toBe(true);
    expect(USAGE_NAMES.has("sideco_cards.add")).toBe(true);
    for (const name of USAGE_NAMES) expect(name).toMatch(/^[a-z_]+(\.[a-z-]+)?$|^[a-z-]+$/);
  });
});

describe("the usage journal, through the companion (T576)", () => {
  const site = (u: Usage) =>
    handler({
      hub: new Hub(memoryJournal()),
      page: { html: "<!doctype html>", build: "0", worker: "" },
      root: "/repo",
      siteDir: join(home, "site"),
      usage: u,
    });
  const ask = (handle: ReturnType<typeof handler>, path: string, body: unknown) =>
    handle(
      new Request(`http://127.0.0.1:1${path}`, {
        method: "POST",
        headers: { host: "127.0.0.1:1", "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  const later = () => new Promise((resolve) => setImmediate(resolve));
  const board = { kind: "create-board", board: "b", title: "Acme secret", format: "kanban" };

  test("a batch of the page is one line a command, with its via, once answered", async () => {
    turnOn();
    const handle = site(usage());
    const done = await ask(handle, "/api/commands", {
      actor: "human",
      from: "page",
      via: "key",
      commands: [board],
    });
    expect(done.status).toBe(200);
    await later();
    expect(lines()).toEqual([
      {
        ts: "2026-12-10T09:12:03.120Z",
        surface: "page",
        name: "create-board",
        via: "key",
        format: "kanban",
        outcome: "ok",
      },
    ]);
  });

  test("the sender says its surface: none is the command line, even as human; a hook's are counted; a refusal says so", async () => {
    turnOn();
    const u = usage();
    const handle = site(u);
    await ask(handle, "/api/commands", { actor: "agent", commands: [board] });
    await ask(handle, "/api/commands", {
      actor: "agent",
      from: "hook",
      session: "s1",
      commands: [{ kind: "prompt", text: "Mon secret" }],
    });
    await ask(handle, "/api/commands", {
      actor: "human",
      via: "key",
      commands: [{ kind: "view", board: "b", view: "folded" }],
    });
    await ask(handle, "/api/commands", {
      actor: "agent",
      commands: [{ kind: "rename", board: "zz", id: "E1", label: "x" }],
    });
    await later();
    u.flush();
    const all = readFileSync(join(home, "usage", "2026-12.jsonl"), "utf8");
    expect(all).not.toContain("secret");
    expect(lines().map((l) => [l.surface, l.name, l.outcome ?? l.n])).toEqual([
      ["cli", "create-board", "ok"],
      ["cli", "view", "ok"],
      ["cli", "rename", "refused"],
      ["hook", "prompt", 1],
    ]);
  });

  test("the page's own gestures come in counts; off, /api/usage refuses and nothing is written (D55 b)", async () => {
    const u = usage();
    const handle = site(u);
    expect((await ask(handle, "/api/usage", { counts: { "page.find": 2 } })).status).toBe(403);
    const asked = (h: ReturnType<typeof handler>) =>
      h(new Request("http://127.0.0.1:1/api/usage", { headers: { host: "127.0.0.1:1" } })).then((r) =>
        r.json(),
      );
    expect(await asked(handle)).toEqual({ on: false });
    await ask(handle, "/api/commands", { actor: "human", from: "page", via: "key", commands: [board] });
    await later();
    u.flush();
    expect(existsSync(join(home, "usage"))).toBe(false);
    turnOn();
    const on = usage();
    const handleOn = site(on);
    expect(await asked(handleOn)).toEqual({ on: true });
    expect(
      (await ask(handleOn, "/api/usage", { counts: { "page.find": 2, "Titre secret": 1 } })).status,
    ).toBe(204);
    on.flush();
    expect(lines()).toEqual([{ day: "2026-12-10", surface: "page", name: "page.find", n: 2 }]);
  });

  test("an MCP call is its tool and action, refused when the tool says so", async () => {
    turnOn();
    const handle = site(usage());
    const call = (args: Record<string, unknown>) =>
      ask(handle, "/mcp", {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "sideco_boards", arguments: args },
      });
    await call({ action: "list" });
    await call({ action: "show", board: "Mon projet secret" });
    await later();
    expect(lines().map((l) => [l.surface, l.name, l.outcome])).toEqual([
      ["mcp", "sideco_boards.list", "ok"],
      ["mcp", "sideco_boards.show", "refused"],
    ]);
  });
});
