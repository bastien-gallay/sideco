/**
 * A space opened through a public host (T466): `sideco share HOST` names one
 * space, the guard lets that host and its https origin in, and the rest stays
 * on this machine: the routes that act on it, the other spaces, and any
 * request Cloudflare Access did not sign.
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

const BASE = "http://127.0.0.1:4747";
const HOST = "test.sideco.dev";
const PAGE = { html: "<!doctype html>", build: "0123456789abcdef", worker: "/* worker */" };
const SIGNED = { "cf-access-authenticated-user-email": "ami@example.org" };

const project = (name: string): string =>
  initRoot(join(realpathSync(mkdtempSync(join(tmpdir(), "sideco-share-"))), name));

function companionOf() {
  const shop = project("shop");
  const blog = project("blog");
  const spaces = new Spaces({ page: PAGE, base: BASE, dataDir: (root) => join(root, ".sideco") });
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
  const server: Server = {
    url: `${BASE}/w/${ids.shop}`,
    fetch: (url, init) =>
      handle(
        new Request(url, { ...init, headers: { ...(init?.headers as object), host: "127.0.0.1:4747" } }),
      ),
    links: "go",
  };
  return { ids, local, remote, server, shop };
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
    const shared = await local("/api/share", { host: HOST, space: ids.shop });
    expect(await shared.json()).toEqual({ shared: { host: HOST, space: ids.shop } });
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

  test("the routes that act on this machine stay on it", async () => {
    const { ids, local, remote } = companionOf();
    await local("/api/share", { host: HOST, space: ids.shop });
    for (const path of ["/mcp", "/api/open", "/api/open-file", "/api/stop"])
      expect([path, (await remote(`/w/${ids.shop}${path}`, { body: {} })).status]).toEqual([path, 403]);
    for (const path of ["/", "/health", "/api/spaces"])
      expect([path, (await remote(path)).status]).toEqual([path, 403]);
    expect((await remote("/api/share", { body: {} })).status).toBe(403);
    expect((await remote("/api/stop", { body: {} })).status).toBe(403);
  });

  test("another space is not found through the host", async () => {
    const { ids, local, remote } = companionOf();
    await local("/api/share", { host: HOST, space: ids.shop });
    expect((await remote(`/w/${ids.blog}/api/workspace`)).status).toBe(404);
  });

  test("a request Cloudflare Access did not sign is unauthorized", async () => {
    const { ids, local, remote } = companionOf();
    await local("/api/share", { host: HOST, space: ids.shop });
    const unsigned = await remote(`/w/${ids.shop}/api/workspace`, {
      headers: { "cf-access-authenticated-user-email": "" },
    });
    expect(unsigned.status).toBe(401);
  });

  test("a write from the host over plain http is cross-origin", async () => {
    const { ids, local, remote } = companionOf();
    await local("/api/share", { host: HOST, space: ids.shop });
    const plain = await remote(`/w/${ids.shop}/api/commands`, {
      body: { actor: "human", commands: [] },
      headers: { origin: `http://${HOST}` },
    });
    expect(plain.status).toBe(403);
  });

  test("stopped, the host is refused again", async () => {
    const { ids, local, remote } = companionOf();
    await local("/api/share", { host: HOST, space: ids.shop });
    expect(await (await local("/api/share", {})).json()).toEqual({ shared: null });
    expect((await remote(`/w/${ids.shop}/api/workspace`)).status).toBe(403);
  });

  test("a space no project has, or a host that is not one, is not shared", async () => {
    const { local } = companionOf();
    expect((await local("/api/share", { host: HOST, space: "nobody-000000" })).status).toBe(404);
    expect((await local("/api/share", { host: "a b/c", space: "x" })).status).toBe(400);
    expect((await local("/api/share", { host: "localhost", space: "x" })).status).toBe(400);
  });

  test("`sideco share HOST` shares this project, `--space ID` another; `--stop` ends it", async () => {
    const { ids, remote, server, shop } = companionOf();
    expect(await share(server, shop, parseArgs([HOST]))).toBe(
      `shared at https://${HOST}/w/${ids.shop}/ (Cloudflare Access lets people in; sideco share --stop ends it)`,
    );
    expect((await remote(`/w/${ids.shop}/api/workspace`)).status).toBe(200);
    await share(server, shop, parseArgs([HOST, "--space", ids.blog]));
    expect((await remote(`/w/${ids.shop}/api/workspace`)).status).toBe(404);
    expect(await share(server, shop, parseArgs(["--stop"]))).toBe("shared no more");
    expect((await remote(`/w/${ids.blog}/api/workspace`)).status).toBe(403);
    expect(share(server, shop, parseArgs([]))).rejects.toThrow("sideco share HOST");
    expect(share(server, shop, parseArgs(["localhost"]))).rejects.toThrow("not a public host");
  });
});
