/**
 * The public demo (T497): one space shared with no door, so anyone writes in
 * it without an identity. The agent's routes stay on this machine, nobody hands
 * over to Claude, a pasted image is refused, and the space keeps within limits.
 */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "../../src/cli/args.ts";
import { parseBatch } from "../../src/cli/argv.ts";
import { initRoot, type Server } from "../../src/cli/client.ts";
import { share } from "../../src/cli/share.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { DEMO_LIMITS, overDemo } from "../../src/server/demo.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { companion, Spaces } from "../../src/server/spaces.ts";
import { workspaces } from "../../src/server/start.ts";

const BASE = "http://127.0.0.1:1";
const HOST = "demo.sideco.dev";
const PAGE = { html: "<!doctype html>", build: "0123456789abcdef", worker: "/* worker */" };
/** What the tunnel adds to every request it brings: no Access token, the demo has no door. */
const TUNNEL = { "cf-connecting-ip": "203.0.113.7" };

const project = (name: string): string =>
  initRoot(join(realpathSync(mkdtempSync(join(tmpdir(), "sideco-demo-"))), name));

async function demo() {
  const shop = project("shop");
  const blog = project("blog");
  const spaces = new Spaces({ page: PAGE, base: BASE, dataDir: (root) => join(root, ".sideco") });
  const handle = companion(spaces);
  const ids = { shop: workspaces()[shop] ?? "", blog: workspaces()[blog] ?? "" };
  spaces.of(shop);
  spaces.of(blog);
  const server: Server = {
    url: `${BASE}/w/${ids.shop}`,
    fetch: (url, init) =>
      handle(new Request(url, { ...init, headers: { ...(init?.headers as object), host: "127.0.0.1:1" } })),
    links: "go",
  };
  const said = await share(server, shop, parseArgs([HOST, "--demo"]));
  const remote = (path: string, body?: unknown) =>
    handle(
      new Request(`http://${HOST}/w/${ids.shop}${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: { host: HOST, origin: `https://${HOST}`, "content-type": "application/json", ...TUNNEL },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
  const write = (script: string, actor = "human") =>
    remote("/api/commands", { actor, commands: parseBatch(script, "commande") });
  return { ids, handle, server, shop, said, remote, write };
}

const boards = (from: number, count: number): string =>
  Array.from({ length: count }, (_, n) => `board new "B${from + n}" --id b${from + n} --format kanban`).join(
    "\n",
  );

describe("the public demo (T497)", () => {
  test("sideco share --demo opens a space to anyone, with no door", async () => {
    const { ids, said, remote } = await demo();
    expect(said).toBe(
      `shared at https://${HOST}/w/${ids.shop}/ as a demo: anyone writes, nobody hands over to Claude (sideco share --stop ends it)`,
    );
    expect((await remote("/api/workspace")).status).toBe(200);
  });

  test("a demo has no door, and no owner", async () => {
    const { server, shop } = await demo();
    await expect(share(server, shop, parseArgs([HOST, "--demo", "--owner", "a@b.fr"]))).rejects.toThrow(
      "a demo has no owner: nobody hands over to Claude",
    );
    await expect(
      share(server, shop, parseArgs([HOST, "--demo", "--team", "amis", "--aud", "x"])),
    ).rejects.toThrow("a demo has no door: --demo goes without --team and --aud");
  });

  test("the agent's routes, the other spaces and the companion stay on this machine", async () => {
    const { ids, handle, remote } = await demo();
    for (const path of ["/api/changes", "/api/wait", "/health"])
      expect((await remote(path)).status).toBe(403);
    expect((await remote("/mcp", {})).status).toBe(403);
    expect((await remote("/api/open", {})).status).toBe(403);
    const other = await handle(
      new Request(`http://${HOST}/w/${ids.blog}/api/workspace`, { headers: { host: HOST, ...TUNNEL } }),
    );
    expect(other.status).toBe(404);
  });

  test("anyone writes as a person, and nobody hands over to Claude", async () => {
    const { remote, write } = await demo();
    expect(await (await remote("/api/reader")).json()).toMatchObject({ handsOver: false });
    expect(
      (await write('board new "Idées" --id idees --format kanban\nadd task "Essai" --lane todo')).status,
    ).toBe(200);
    expect((await write(boards(0, 1), "agent")).status).toBe(403);
    const handOver = await remote("/api/commands", {
      actor: "human",
      commands: [{ kind: "pass", board: "idees", to: "agent" }],
    });
    expect(await handOver.json()).toEqual({
      error: "through the public host, only the owner hands over to Claude",
    });
  });

  test("a pasted image is refused, with why", async () => {
    const { remote } = await demo();
    const kept = await remote("/api/files", { base64: "iVBORw0KGgo=" });
    expect(kept.status).toBe(403);
    expect(await kept.json()).toEqual({ error: "the demo keeps no image" });
  });

  test("the space keeps within its limits, and says which one a batch went past", async () => {
    const { write } = await demo();
    expect((await write(boards(0, DEMO_LIMITS.boards))).status).toBe(200);
    const over = await write(boards(DEMO_LIMITS.boards, 1));
    expect(over.status).toBe(400);
    expect(await over.json()).toMatchObject({ error: `the demo holds ${DEMO_LIMITS.boards} boards at most` });
    expect(await (await write(boards(100, DEMO_LIMITS.batch + 1))).json()).toEqual({
      error: `a batch holds ${DEMO_LIMITS.batch} commands at most in the demo`,
    });
  });

  test("a full board refuses one card more, and closes nothing else", async () => {
    const { write } = await demo();
    const cards = (count: number, board: string): string =>
      Array.from({ length: count }, (_, n) => `add task "C${n}" --lane todo --board ${board}`).join("\n");
    expect((await write(boards(0, 2))).status).toBe(200);
    // Filled batch by batch, each within the demo's batch.
    for (let left = DEMO_LIMITS.cards; left > 0; left -= DEMO_LIMITS.batch)
      expect((await write(cards(Math.min(left, DEMO_LIMITS.batch), "b0"))).status).toBe(200);
    const over = await write(cards(1, "b0"));
    expect(await over.json()).toMatchObject({
      error: `a board holds ${DEMO_LIMITS.cards} cards at most in the demo`,
    });
    expect((await write(cards(1, "b1"))).status).toBe(200);
    expect((await write("rm T1 --board b0")).status).toBe(200);
    expect((await write(cards(1, "b0"))).status).toBe(200);
  });

  test("the guide says the limits the code keeps", () => {
    const guide = readFileSync(join(import.meta.dir, "../../docs/guide.fr.md"), "utf8");
    const { boards, removed, cards, links, notes, batch } = DEMO_LIMITS;
    for (const said of [
      `${boards} tableaux`,
      `${removed} tableaux retirés`,
      `${cards} cartes`,
      `${links} liens`,
      `${notes} notes`,
      `${batch} commandes`,
    ])
      expect(guide).toContain(said);
  });

  test("past its events since the last reset, the demo takes no more writes, and still reads (T533)", () => {
    const hub = new Hub(memoryJournal());
    hub.dispatch(
      parseBatch('board new "Idées" --id idees --format kanban', undefined).map((c) => parseCommand(c)),
      {
        actor: "human",
      },
    );
    const write = () =>
      hub.dispatch(
        parseBatch('add task "Une de plus" --lane todo --board idees', undefined).map((c) => parseCommand(c)),
        { actor: "human" },
        overDemo,
      );
    expect(() => write()).not.toThrow();
    hub.workspace.seq = DEMO_LIMITS.events;
    expect(() => write()).toThrow("The demo is full until its next reset");
    expect(hub.workspace.boards[0]?.elements).toHaveLength(1);
  });

  test("a batch is short in the demo (T533)", () => {
    expect(DEMO_LIMITS.batch).toBe(20);
  });
});
