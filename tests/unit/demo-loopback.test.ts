/**
 * The machine is its loopback (T545): a request is this machine's only if it
 * came from 127.0.0.1, whatever its headers say. In a container, the host and
 * the tunnel arrive from the bridge's gateway: they are the public, and only a
 * command run inside (`docker exec sideco reset`) acts on the demo. The gate's
 * `/health` stays as it was.
 */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "../../src/cli/args.ts";
import { initRoot, type Server } from "../../src/cli/client.ts";
import { share } from "../../src/cli/share.ts";
import { heardFrom } from "../../src/server/peer.ts";
import { companion, Spaces } from "../../src/server/spaces.ts";
import { workspaces } from "../../src/server/start.ts";

const BASE = "http://127.0.0.1:1";
const HOST = "demo.sideco.dev";
const PAGE = { html: "<!doctype html>", build: "0123456789abcdef", worker: "/* worker */" };
/** Where the host and the tunnel reach a container from: its bridge's gateway. */
const GATEWAY = "172.19.0.1";

async function demo(shared = true) {
  const root = initRoot(join(realpathSync(mkdtempSync(join(tmpdir(), "sideco-loopback-"))), "shop"));
  const spaces = new Spaces({ page: PAGE, base: BASE, dataDir: (dir) => join(dir, ".sideco") });
  const handle = companion(spaces);
  const id = workspaces()[root] ?? "";
  spaces.of(root);
  const server: Server = {
    url: `${BASE}/w/${id}`,
    fetch: (url, init) =>
      handle(new Request(url, { ...init, headers: { ...(init?.headers as object), host: "127.0.0.1:1" } })),
    links: "go",
  };
  if (shared) await share(server, root, parseArgs([HOST, "--demo"]));
  /** A request with this machine's headers, no tunnel's, from `address`. */
  const from = (address: string, path: string, body?: unknown) => {
    const text = body === undefined ? undefined : JSON.stringify(body);
    const request = new Request(`${BASE}${path}`, {
      method: text === undefined ? "GET" : "POST",
      headers: {
        host: "127.0.0.1:1",
        "content-type": "application/json",
        ...(text === undefined ? {} : { "content-length": String(Buffer.byteLength(text)) }),
      },
      body: text,
    });
    heardFrom(request, address);
    return handle(request);
  };
  return { id, from };
}

describe("the machine is its loopback (T545)", () => {
  test("from the bridge's gateway, the demo's acting routes are refused, whatever the headers say", async () => {
    const { id, from } = await demo();
    for (const [path, body] of [
      [`/w/${id}/api/reset`, { seed: "" }],
      [`/w/${id}/api/stop`, {}],
      [`/w/${id}/mcp`, {}],
      ["/api/stop", {}],
      ["/api/share", {}],
    ] as const)
      expect([path, (await from(GATEWAY, path, body)).status]).toEqual([path, 403]);
  });

  test("the gate's /health answers from anywhere, as before", async () => {
    const { from } = await demo();
    const answer = await from(GATEWAY, "/health");
    expect(answer.status).toBe(200);
    expect(((await answer.json()) as { ok: boolean }).ok).toBe(true);
  });

  test("from the bridge's gateway, the demo is a visitor's: it reads, and may not hand over", async () => {
    const { id, from } = await demo();
    const answer = await from(GATEWAY, `/w/${id}/api/reader`);
    expect(answer.status).toBe(200);
    expect(await answer.json()).toMatchObject({ handsOver: false });
  });

  test("a container serving no demo stays its owner's, from the gateway too", async () => {
    const { id, from } = await demo(false);
    expect((await from(GATEWAY, "/api/spaces")).status).toBe(200);
    expect((await from(GATEWAY, `/w/${id}/api/reader`)).status).toBe(200);
  });

  test("only GET /health is let through from the gateway", async () => {
    const { from } = await demo();
    expect((await from(GATEWAY, "/health", {})).status).toBe(403);
  });

  test("from the loopback, inside the container, the machine still acts", async () => {
    const { id, from } = await demo();
    for (const address of ["127.0.0.1", "::1", "::ffff:127.0.0.1"])
      expect((await from(address, `/w/${id}/api/reset`, { seed: "" })).status).not.toBe(403);
  });
});
