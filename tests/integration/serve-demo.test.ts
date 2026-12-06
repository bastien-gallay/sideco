/**
 * A companion that starts as the demo (T497): `sideco serve --demo HOST`, or
 * SIDECO_DEMO_HOST, shares the project it serves with no second command, so a
 * container that restarts comes back as the demo.
 */
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initRoot } from "../../src/cli/client.ts";
import { type Running, start, workspaces } from "../../src/server/start.ts";

const HOST = "demo.sideco.dev";
const project = (name: string): string =>
  initRoot(join(realpathSync(mkdtempSync(join(tmpdir(), "sideco-serve-demo-"))), name));
let running: Running | undefined;
afterEach(() => running?.stop());

/** A request the tunnel brings to the demo's host: no Access token, the demo has none. */
const fromTunnel = (path: string, body?: unknown): Promise<Response> =>
  fetch(`${running?.base}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      host: HOST,
      origin: `https://${HOST}`,
      "content-type": "application/json",
      "cf-connecting-ip": "203.0.113.7",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

test("started as the demo, the project it serves is open to anyone at once", async () => {
  const shop = project("shop");
  running = await start(shop, 0, { demo: HOST });
  const id = workspaces()[shop];
  expect(await (await fromTunnel(`/w/${id}/api/reader`)).json()).toMatchObject({ handsOver: false });
  expect((await fromTunnel(`/w/${id}/api/files`, { base64: "iVBORw0KGgo=" })).status).toBe(403);
  expect((await fromTunnel(`/w/${id}/api/changes`)).status).toBe(403);
});

test("a demo host that is no public host stops the start, and says why", async () => {
  await expect(start(project("shop"), 0, { demo: "localhost" })).rejects.toThrow(
    "localhost is not a public host",
  );
});
