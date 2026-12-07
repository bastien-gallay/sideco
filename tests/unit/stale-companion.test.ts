/**
 * A companion that runs older code than its folder holds says so (T394): in its
 * health notes, for the command line, and in its presence, for the page, which
 * hears it again when it turns stale while open.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pkg from "../../package.json";
import type { CodeAge } from "../../src/server/code-age.ts";
import { handler } from "../../src/server/http.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { companion, Spaces } from "../../src/server/spaces.ts";
import { frames } from "../sse.ts";
import { T0 } from "../support.ts";

const BASE = "http://127.0.0.1:1";
const PAGE = { html: "<!doctype html>", build: "0123456789abcdef", worker: "/* worker */" };
const STARTED = new Date("2026-12-04T08:15:00Z");
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** The age of a code whose staleness the test sets. */
function age(): CodeAge & { turn(): void } {
  let stale = false;
  return { started: STARTED, stale: () => stale, turn: () => (stale = true) };
}

function space(code: CodeAge, keepaliveMs?: number) {
  const dir = mkdtempSync(join(tmpdir(), "sideco-stale-"));
  dirs.push(dir);
  const hub = new Hub(memoryJournal(), () => new Date(T0));
  const handle = handler({ hub, page: PAGE, root: "/repo", siteDir: join(dir, "site"), code, keepaliveMs });
  const get = (path: string) => handle(new Request(`${BASE}${path}`, { headers: { host: "127.0.0.1:1" } }));
  return { hub, get };
}

describe("a companion older than its code (T394)", () => {
  test("its health note says when it started, and stale once its code changed", async () => {
    const code = age();
    const { get } = space(code);
    expect(await (await get("/health")).json()).not.toHaveProperty("stale");
    code.turn();
    expect(await (await get("/health")).json()).toMatchObject({
      stale: true,
      started: STARTED.toISOString(),
    });
  });

  test("its presence tells the page, with the hour it started", async () => {
    const code = age();
    code.turn();
    const { hub, get } = space(code);
    const stream = frames(await get("/api/events"));
    expect(await stream.next()).toEqual({
      id: undefined,
      event: "presence",
      data: { listening: [], run: hub.run, build: PAGE.build, stale: true, started: STARTED.toISOString() },
    });
    await stream.close();
  });

  test("a page already open hears it at the next keepalive, once", async () => {
    const code = age();
    const { get } = space(code, 20);
    const stream = frames(await get("/api/events"));
    expect((await stream.next()).data).not.toHaveProperty("stale");
    code.turn();
    // The keepalive, then the presence it brings; the next keepalive brings none.
    expect(await stream.next()).toMatchObject({ event: undefined, data: null });
    expect(await stream.next()).toMatchObject({ event: "presence", data: { stale: true } });
    expect(await stream.next()).toMatchObject({ event: undefined, data: null });
    expect(await stream.next()).toMatchObject({ event: undefined, data: null });
    await stream.close();
  });

  test("the companion's own health note says it too", async () => {
    const code = age();
    code.turn();
    const spaces = new Spaces({ page: PAGE, base: BASE, dataDir: (root) => join(root, ".sideco"), code });
    const response = await companion(spaces)(
      new Request(`${BASE}/health`, { headers: { host: "127.0.0.1:1" } }),
    );
    expect(await response.json()).toMatchObject({
      name: "sideco",
      version: pkg.version,
      stale: true,
      started: STARTED.toISOString(),
    });
  });
});
