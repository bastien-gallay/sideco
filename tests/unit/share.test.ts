/**
 * A space opened through a public host (T466): `sideco share HOST` names one
 * space, the guard lets that host and its https origin in, and the rest stays
 * on this machine: the routes that act on it, the other spaces, and any
 * request Cloudflare Access did not sign: its token is checked (T467), and a
 * request bearing any Cf-* header is public whatever its Host.
 */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "../../src/cli/args.ts";
import { initRoot, type Server } from "../../src/cli/client.ts";
import { share } from "../../src/cli/share.ts";
import { companion, Spaces } from "../../src/server/spaces.ts";
import { workspaces } from "../../src/server/start.ts";
import { AUD, accessKey, accessToken, TEAM } from "../access.ts";

const BASE = "http://127.0.0.1:4747";
const HOST = "test.sideco.dev";
const PAGE = { html: "<!doctype html>", build: "0123456789abcdef", worker: "/* worker */" };
const KEY = await accessKey("k1");
const TOKEN = await accessToken(KEY);
const SIGNED = { "cf-access-jwt-assertion": TOKEN, "cf-connecting-ip": "203.0.113.7" };
const DOOR = { team: TEAM, aud: AUD };

const project = (name: string): string =>
  initRoot(join(realpathSync(mkdtempSync(join(tmpdir(), "sideco-share-"))), name));

function companionOf() {
  const shop = project("shop");
  const blog = project("blog");
  const spaces = new Spaces({
    page: PAGE,
    base: BASE,
    dataDir: (root) => join(root, ".sideco"),
    accessKeys: async (team) => (team === TEAM ? [KEY.jwk] : []),
  });
  const handle = companion(spaces);
  const ids = { shop: workspaces()[shop] ?? "", blog: workspaces()[blog] ?? "" };
  spaces.of(shop);
  spaces.of(blog);
  const local = (path: string, body?: unknown) =>
    handle(
      new Request(`${BASE}${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: { host: "127.0.0.1:4747", "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
  const remote = (path: string, init: { body?: unknown; headers?: Record<string, string> } = {}) =>
    handle(
      new Request(`http://${HOST}${path}`, {
        method: init.body === undefined ? "GET" : "POST",
        headers: {
          host: HOST,
          origin: `https://${HOST}`,
          "content-type": "application/json",
          ...SIGNED,
          ...init.headers,
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      }),
    );
  /** A request the tunnel brought, its Host rewritten to this machine's, as cloudflared's httpHostHeader does. */
  const tunnelled = (path: string, body?: unknown, headers: Record<string, string> = {}) =>
    handle(
      new Request(`${BASE}${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: { host: "127.0.0.1:4747", "content-type": "application/json", ...SIGNED, ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
  const server: Server = {
    url: `${BASE}/w/${ids.shop}`,
    fetch: (url, init) =>
      handle(
        new Request(url, { ...init, headers: { ...(init?.headers as object), host: "127.0.0.1:4747" } }),
      ),
    links: "go",
  };
  return { ids, local, remote, tunnelled, server, shop };
}

describe("a space shared through a public host (T466)", () => {
  test("unshared, the public host is refused as before", async () => {
    const { ids, remote } = companionOf();
    const refused = await remote(`/w/${ids.shop}/api/workspace`);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ error: "unexpected host" });
  });

  test("shared, the space reads and writes through the host and its https origin", async () => {
    const { ids, local, remote } = companionOf();
    const shared = await local("/api/share", { host: HOST, space: ids.shop, ...DOOR });
    expect(await shared.json()).toEqual({ shared: { host: HOST, space: ids.shop, ...DOOR } });
    expect((await remote(`/w/${ids.shop}/`)).status).toBe(200);
    expect((await remote(`/w/${ids.shop}/api/workspace`)).status).toBe(200);
    const wrote = await remote(`/w/${ids.shop}/api/commands`, {
      body: {
        actor: "human",
        commands: [{ kind: "create-board", board: "b", title: "B", format: "kanban" }],
      },
    });
    expect(wrote.status).toBe(200);
  });

  test("a gesture through the door carries the e-mail Access signed for; one here, none (T315)", async () => {
    const { ids, local, remote } = companionOf();
    await local("/api/share", { host: HOST, space: ids.shop, ...DOOR });
    const commands = [
      { kind: "create-board", board: "b", title: "B", format: "kanban" },
      { kind: "note", board: "b", text: "Qui réserve ?" },
    ];
    expect((await remote(`/w/${ids.shop}/api/commands`, { body: { actor: "human", commands } })).status).toBe(
      200,
    );
    const read = async () =>
      ((await (await local(`/w/${ids.shop}/api/workspace`)).json()) as { boards: { notes: object[] }[] })
        .boards[0]?.notes;
    expect((await read())?.[0]).toMatchObject({ author: "ami@example.org" });
    const here = { actor: "human", commands: [{ kind: "note", board: "b", text: "Le stock" }] };
    await local(`/w/${ids.shop}/api/commands`, here);
    expect((await read())?.[1]).not.toHaveProperty("author");
  });

  test("through the door, only a person writes: never as the agent nor the system (T315)", async () => {
    const { ids, local, remote } = companionOf();
    await local("/api/share", { host: HOST, space: ids.shop, ...DOOR });
    for (const actor of ["agent", "system"]) {
      const body = { actor, commands: [{ kind: "create-board", board: "b", title: "B", format: "kanban" }] };
      expect([actor, (await remote(`/w/${ids.shop}/api/commands`, { body })).status]).toEqual([actor, 403]);
    }
  });

  test("the routes that act on this machine stay on it", async () => {
    const { ids, local, remote } = companionOf();
    await local("/api/share", { host: HOST, space: ids.shop, ...DOOR });
    for (const path of ["/mcp", "/api/open", "/api/open-file", "/api/stop"])
      expect([path, (await remote(`/w/${ids.shop}${path}`, { body: {} })).status]).toEqual([path, 403]);
    // The agent's routes too (T467): what changed, and the wait for a hand-over.
    for (const path of ["/api/changes?session=s1", "/api/wait?session=s1&timeout=1"])
      expect([path, (await remote(`/w/${ids.shop}${path}`)).status]).toEqual([path, 403]);
    for (const path of ["/health", "/api/spaces"])
      expect([path, (await remote(path)).status]).toEqual([path, 403]);
    // The root sends a guest on (T468), but only to read it.
    expect((await remote("/", { body: {} })).status).toBe(403);
    expect((await remote("/api/share", { body: {} })).status).toBe(403);
    expect((await remote("/api/stop", { body: {} })).status).toBe(403);
  });

  test("the host's root sends a guest on to the shared space (T468)", async () => {
    const { ids, local, remote, tunnelled } = companionOf();
    await local("/api/share", { host: HOST, space: ids.shop, ...DOOR });
    for (const root of [await remote("/"), await tunnelled("/")]) {
      expect(root.status).toBe(302);
      expect(root.headers.get("location")).toBe(`/w/${ids.shop}/`);
    }
    expect((await remote("/?lang=fr")).headers.get("location")).toBe(`/w/${ids.shop}/?lang=fr`);
    // Only a guest the door let in learns where the space is.
    expect((await remote("/", { headers: { "cf-access-jwt-assertion": "" } })).status).toBe(401);
    // This machine's root stays its own.
    expect((await local("/")).status).not.toBe(403);
  });

  test("another space is not found through the host", async () => {
    const { ids, local, remote } = companionOf();
    await local("/api/share", { host: HOST, space: ids.shop, ...DOOR });
    expect((await remote(`/w/${ids.blog}/api/workspace`)).status).toBe(404);
  });

  test("a request Cloudflare Access did not sign is unauthorized", async () => {
    const { ids, local, remote } = companionOf();
    await local("/api/share", { host: HOST, space: ids.shop, ...DOOR });
    const unsigned = await remote(`/w/${ids.shop}/api/workspace`, {
      headers: { "cf-access-jwt-assertion": "" },
    });
    expect(unsigned.status).toBe(401);
    // An e-mail header alone, as T466 took, is no longer enough (T467).
    const told = await remote(`/w/${ids.shop}/api/workspace`, {
      headers: { "cf-access-jwt-assertion": "", "cf-access-authenticated-user-email": "ami@example.org" },
    });
    expect(told.status).toBe(401);
    const elsewhere = await accessToken(KEY, { aud: ["another-application"] });
    const wrongAud = await remote(`/w/${ids.shop}/api/workspace`, {
      headers: { "cf-access-jwt-assertion": elsewhere },
    });
    expect(wrongAud.status).toBe(401);
  });

  test("a tunnel that names this machine as its host is still public (T467)", async () => {
    const { ids, local, tunnelled } = companionOf();
    expect((await tunnelled(`/w/${ids.shop}/mcp`, {})).status).toBe(403);
    expect((await tunnelled("/health")).status).toBe(403);
    await local("/api/share", { host: HOST, space: ids.shop, ...DOOR });
    expect((await tunnelled(`/w/${ids.shop}/mcp`, {})).status).toBe(403);
    expect((await tunnelled(`/w/${ids.shop}/api/open`, {})).status).toBe(403);
    expect((await tunnelled(`/w/${ids.blog}/api/workspace`)).status).toBe(404);
    expect(
      (await tunnelled(`/w/${ids.shop}/api/workspace`, undefined, { "cf-access-jwt-assertion": "" })).status,
    ).toBe(401);
    expect((await tunnelled(`/w/${ids.shop}/api/workspace`)).status).toBe(200);
  });

  test("a write from the host over plain http is cross-origin", async () => {
    const { ids, local, remote } = companionOf();
    await local("/api/share", { host: HOST, space: ids.shop, ...DOOR });
    const plain = await remote(`/w/${ids.shop}/api/commands`, {
      body: { actor: "human", commands: [] },
      headers: { origin: `http://${HOST}` },
    });
    expect(plain.status).toBe(403);
  });

  test("stopped, the host is refused again", async () => {
    const { ids, local, remote } = companionOf();
    await local("/api/share", { host: HOST, space: ids.shop, ...DOOR });
    expect(await (await local("/api/share", {})).json()).toEqual({ shared: null });
    expect((await remote(`/w/${ids.shop}/api/workspace`)).status).toBe(403);
  });

  test("a space no project has, a host that is not one, or a door that is not there, is not shared", async () => {
    const { ids, local } = companionOf();
    expect((await local("/api/share", { host: HOST, space: "nobody-000000", ...DOOR })).status).toBe(404);
    expect((await local("/api/share", { host: "a b/c", space: "x", ...DOOR })).status).toBe(400);
    expect((await local("/api/share", { host: "localhost", space: "x", ...DOOR })).status).toBe(400);
    // The door is asked for its keys at once: a team Access does not know is no door (T315).
    const unknown = await local("/api/share", { host: HOST, space: ids.shop, team: "personne", aud: AUD });
    expect(unknown.status).toBe(400);
    expect(await unknown.json()).toEqual({
      error: "no Access team answers at personne.cloudflareaccess.com",
    });
  });

  test("through the host, only the owner hands over to Claude (T470)", async () => {
    const { ids, local, remote } = companionOf();
    const pass = { actor: "human", commands: [{ kind: "pass", board: "b", to: "agent" }] };
    const board = {
      actor: "human",
      commands: [{ kind: "create-board", board: "b", title: "B", format: "kanban" }],
    };
    const reader = async (headers: Record<string, string> = {}) =>
      (await (await remote(`/w/${ids.shop}/api/reader`, { headers })).json()) as {
        handsOver: boolean;
        trail: string;
        owner?: string;
      };
    // Without an owner, nobody hands over through the host; a guest still writes.
    await local("/api/share", { host: HOST, space: ids.shop, ...DOOR });
    expect((await remote(`/w/${ids.shop}/api/commands`, { body: board })).status).toBe(200);
    expect((await remote(`/w/${ids.shop}/api/commands`, { body: pass })).status).toBe(403);
    // Each reader reads their own undo trail (T473): a guest's is their e-mail.
    expect(await reader()).toEqual({ handsOver: false, trail: "ami" });
    await local("/api/share", { host: HOST, space: ids.shop, ...DOOR, owner: "Moi@Example.org" });
    const guest = { "cf-access-jwt-assertion": await accessToken(KEY, { email: "ami@example.org" }) };
    const owner = { "cf-access-jwt-assertion": await accessToken(KEY, { email: "moi@example.org" }) };
    const refused = await remote(`/w/${ids.shop}/api/commands`, { body: pass, headers: guest });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({
      error: "through the public host, only the owner hands over to Claude",
    });
    // The owner by the part of their e-mail before its @, never the whole of it (T474).
    expect(await reader(guest)).toEqual({ handsOver: false, trail: "ami", owner: "moi" });
    // The rule is Claude's turn: a guest may still hand the turn back to a person.
    const back = { actor: "human", commands: [{ kind: "pass", board: "b", to: "human" }] };
    expect((await remote(`/w/${ids.shop}/api/commands`, { body: back, headers: guest })).status).toBe(200);
    expect((await remote(`/w/${ids.shop}/api/commands`, { body: pass, headers: owner })).status).toBe(200);
    expect(await reader(owner)).toEqual({ handsOver: true, trail: "moi", owner: "moi" });
    // On this machine, nothing changes.
    expect((await local(`/w/${ids.shop}/api/commands`, pass)).status).toBe(200);
    expect(await (await local(`/w/${ids.shop}/api/reader`)).json()).toEqual({
      handsOver: true,
      trail: "human",
    });
    expect((await local("/api/share", { host: HOST, space: ids.shop, ...DOOR, owner: "moi" })).status).toBe(
      400,
    );
  });

  test("through the host, the agent is told who writes: Access says it, never the page (T472)", async () => {
    const { ids, local, remote } = companionOf();
    await local("/api/share", { host: HOST, space: ids.shop, ...DOOR });
    const where = { tab: "t1", board: "b", what: "note", who: "personne@example.org" };
    expect((await remote(`/w/${ids.shop}/api/writing`, { body: where })).status).toBe(200);
    await local(`/w/${ids.shop}/api/writing`, { ...where, tab: "t2", what: "reply", on: "N1" });
    const told = (await (await local(`/w/${ids.shop}/api/changes?session=s1`)).json()) as {
      writing?: string;
    };
    expect(told.writing).toBe(
      "the human is writing: a note (board b, by ami@example.org), a reply on N1 (board b)",
    );
  });

  test("a guest's page reads people by the part of their e-mail before its @, this machine's whole (T477)", async () => {
    const { ids, local, remote } = companionOf();
    await local("/api/share", { host: HOST, space: ids.shop, ...DOOR, owner: "moi@example.org" });
    const wrote = await remote(`/w/${ids.shop}/api/commands`, {
      body: {
        actor: "human",
        commands: [
          { kind: "create-board", board: "b", title: "B", format: "kanban" },
          { kind: "add", board: "b", type: "task", label: "Sien", lane: "todo" },
        ],
      },
    });
    expect(wrote.status).toBe(200);
    const seen = await (await remote(`/w/${ids.shop}/api/workspace`)).text();
    expect(seen).not.toContain("@example.org");
    expect(seen).toContain('"author":"ami"');
    expect(seen).toContain('"ami":{');
    expect(await (await remote(`/w/${ids.shop}/api/history?upTo=99`)).text()).not.toContain("@example.org");
    // Another guest changed ami's card since: the refused Undo names them, never by their address.
    const autre = { "cf-access-jwt-assertion": await accessToken(KEY, { email: "autre@example.org" }) };
    const rename = { kind: "rename", board: "b", id: "T1", label: "Relu" };
    await remote(`/w/${ids.shop}/api/commands`, {
      body: { actor: "human", commands: [rename] },
      headers: autre,
    });
    const undo = { actor: "human", commands: [{ kind: "undo", board: "b" }] };
    const refused = await (await remote(`/w/${ids.shop}/api/commands`, { body: undo })).text();
    expect(refused).toContain("changed since by autre");
    expect(refused).not.toContain("@example.org");
    expect(await (await local(`/w/${ids.shop}/api/workspace`)).text()).toContain(
      '"author":"ami@example.org"',
    );
  });

  test("`sideco share HOST` shares this project, `--space ID` another; `--stop` ends it", async () => {
    const { ids, remote, server, shop } = companionOf();
    const door = ["--team", TEAM, "--aud", AUD];
    expect(await share(server, shop, parseArgs([HOST, ...door]))).toBe(
      `shared at https://${HOST}/w/${ids.shop}/ (Cloudflare Access lets people in; sideco share --stop ends it)`,
    );
    expect((await remote(`/w/${ids.shop}/api/workspace`)).status).toBe(200);
    await share(server, shop, parseArgs([HOST, "--space", ids.blog, ...door]));
    expect((await remote(`/w/${ids.shop}/api/workspace`)).status).toBe(404);
    expect(await share(server, shop, parseArgs(["--stop"]))).toBe("shared no more");
    expect((await remote(`/w/${ids.blog}/api/workspace`)).status).toBe(403);
    expect(share(server, shop, parseArgs([]))).rejects.toThrow("sideco share HOST");
    expect(share(server, shop, parseArgs(["localhost", ...door]))).rejects.toThrow("not a public host");
    // Who may come in is Access's to say: the companion needs to know which door to believe.
    expect(share(server, shop, parseArgs([HOST]))).rejects.toThrow("--team TEAM --aud AUD");
    expect(share(server, shop, parseArgs([HOST, "--team", "a b", "--aud", AUD]))).rejects.toThrow(
      "not a team",
    );
    // `--owner EMAIL`: the one person who hands over to Claude through the host (T470).
    expect(await share(server, shop, parseArgs([HOST, ...door, "--owner", "moi@example.org"]))).toBe(
      `shared at https://${HOST}/w/${ids.shop}/, moi@example.org alone sends to Claude (Cloudflare Access lets people in; sideco share --stop ends it)`,
    );
  });
});
