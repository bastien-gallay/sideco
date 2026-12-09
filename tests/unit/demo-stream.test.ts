/**
 * What the demo's stream costs a stranger's page (T542): far behind, it catches
 * up from a snapshot; it opens few streams, from one address and in all; a
 * stream nobody reads is let go past what it may hold; and the places being
 * written are forgotten once stale, and bounded.
 */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "../../src/cli/args.ts";
import { initRoot, type Server } from "../../src/cli/client.ts";
import { share } from "../../src/cli/share.ts";
import { DEMO_LIMITS } from "../../src/server/demo.ts";
import { companion, Spaces } from "../../src/server/spaces.ts";
import { workspaces } from "../../src/server/start.ts";
import { TYPING_KEPT, Typing, WRITING_MS } from "../../src/server/typing.ts";

const BASE = "http://127.0.0.1:1";
const HOST = "demo.sideco.dev";
const PAGE = { html: "<!doctype html>", build: "0123456789abcdef", worker: "/* worker */" };

async function demo() {
  const root = initRoot(join(realpathSync(mkdtempSync(join(tmpdir(), "sideco-stream-"))), "shop"));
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
  await share(server, root, parseArgs([HOST, "--demo"]));
  /** This machine writes, as the agent: no demo limit, so the journal grows as a test needs. */
  const local = (commands: unknown[]) =>
    handle(
      new Request(`${BASE}/w/${id}/api/commands`, {
        method: "POST",
        headers: { host: "127.0.0.1:1", "content-type": "application/json" },
        body: JSON.stringify({ actor: "agent", commands }),
      }),
    );
  /** A stranger's request, from `address`. */
  const visit = (path: string, address = "203.0.113.7", headers: Record<string, string> = {}) =>
    handle(
      new Request(`http://${HOST}/w/${id}${path}`, {
        headers: { host: HOST, origin: `https://${HOST}`, "cf-connecting-ip": address, ...headers },
      }),
    );
  return { local, visit };
}

const labels = (count: number, from = 0) => Array.from({ length: count }, (_, n) => `l${from + n}`);

/** The first frame a stream sends. */
async function firstFrame(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  const chunk = await reader?.read();
  await reader?.cancel();
  // Past the field that says how soon to ask again (T625): the frame itself.
  return new TextDecoder().decode(chunk?.value).replace(/^retry: \d+\n/, "");
}

describe("the demo's stream (T542)", () => {
  test("a stranger far behind catches up from a snapshot, never from the whole journal", async () => {
    const { local, visit } = await demo();
    await local([
      { kind: "create-board", board: "b", title: "B", format: "kanban" },
      { kind: "add", board: "b", type: "task", label: "c", lane: "todo" },
    ]);
    const { seq } =
      (await // A card takes 500 labels at most a command: two make the journal longer than a page catches up from.
      (
        await local([
          { kind: "label", board: "b", id: "T1", labels: labels(DEMO_LIMITS.behind / 2 + 10) },
          { kind: "label", board: "b", id: "T1", labels: labels(DEMO_LIMITS.behind / 2 + 10, 1000) },
        ])
      ).json()) as { seq: number };
    expect(await firstFrame(await visit("/api/events?after=0"))).toStartWith("event: snapshot\n");
    // A stranger's page keeps the browser's pace to come back: only this machine's asks every half second (T625).
    const raw = (await visit("/api/events?after=0")).body?.getReader();
    expect(new TextDecoder().decode((await raw?.read())?.value)).not.toContain("retry:");
    await raw?.cancel();
    expect(await firstFrame(await visit("/api/events", undefined, { "last-event-id": "1" }))).toStartWith(
      "event: snapshot\n",
    );
    // A page a few events behind goes on from where it was.
    expect(
      await firstFrame(await visit("/api/events", undefined, { "last-event-id": String(seq - 3) })),
    ).toStartWith(`id: ${seq - 2}\n`);
  });

  test("an address opens a few streams, and the demo a bounded number in all", async () => {
    const { visit } = await demo();
    const open: Response[] = [];
    for (let n = 0; n < DEMO_LIMITS.streamsFrom; n++) open.push(await visit("/api/events?snapshot=1"));
    expect(open.map((r) => r.status)).toEqual(open.map(() => 200));
    const more = await visit("/api/events?snapshot=1");
    expect(more.status).toBe(429);
    expect(await more.json()).toEqual({
      error: `an address follows the demo in ${DEMO_LIMITS.streamsFrom} pages at most`,
    });
    // One let go, another comes.
    await open.pop()?.body?.cancel();
    expect((await visit("/api/events?snapshot=1")).status).toBe(200);
    // Other addresses, up to the demo's whole.
    let last = 200;
    for (let n = 0; n < DEMO_LIMITS.streams && last === 200; n++)
      last = (await visit("/api/events?snapshot=1", `10.${Math.floor(n / 250)}.${n % 250}.1`)).status;
    expect(last).toBe(503);
  });

  test("a stream nobody reads is let go past what it may hold", async () => {
    const { local, visit } = await demo();
    await local([
      { kind: "create-board", board: "b", title: "B", format: "kanban" },
      { kind: "add", board: "b", type: "task", label: "c", lane: "todo" },
    ]);
    const unread = await visit("/api/events?snapshot=1");
    const detail = (n: number) => `${n} ${"x".repeat(1990)}`;
    // Each batch weighs about a megabyte as one frame, more than the stream may hold together.
    const batches = Math.ceil(DEMO_LIMITS.queued / 1_000_000) + 2;
    for (let b = 0; b < batches; b++)
      await local(
        Array.from({ length: 500 }, (_, n) => ({
          kind: "annotate",
          board: "b",
          id: "T1",
          detail: detail(b * 500 + n),
        })),
      );
    const reader = unread.body?.getReader();
    let done = false;
    for (let n = 0; n < 1000 && !done; n++)
      done = (await reader?.read().catch(() => ({ done: true })))?.done ?? true;
    expect(done).toBe(true);
    // Several megabytes go through the hub: under a second alone, 6.7 s in a loaded suite (T597).
  }, 30_000);

  test("the places being written are forgotten once stale, and bounded", () => {
    let now = 0;
    const typing = new Typing(() => now);
    const where = { board: "b", on: "T1", what: "detail" as const };
    typing.set("old", where);
    now = WRITING_MS + 1;
    typing.set("new", where);
    expect(typing.size).toBe(1);
    for (let n = 0; n < TYPING_KEPT + 10; n++) typing.set(`tab${n}`, where);
    expect(typing.size).toBe(TYPING_KEPT);
  });

  test("the history a page asks for is the journal's, said again only once it changed", async () => {
    const { local, visit } = await demo();
    await local([{ kind: "create-board", board: "b", title: "B", format: "kanban" }]);
    const first = await (await visit("/api/history?upTo=100")).text();
    expect(await (await visit("/api/history?upTo=100")).text()).toBe(first);
    await local([{ kind: "add", board: "b", type: "task", label: "c", lane: "todo" }]);
    const after = (await (await visit("/api/history?upTo=100")).json()) as { events: unknown[] };
    expect(after.events.length).toBe((JSON.parse(first) as { events: unknown[] }).events.length + 1);
  });
});
