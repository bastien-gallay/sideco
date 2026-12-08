/**
 * The relay ends the session it opened (T567): a `sideco mcp` that made up its own session
 * (mcp-xxxx, no SIDECO_SESSION nor CLAUDE_CODE_SESSION_ID) ends it when its client goes, by
 * stdin closed or by a signal, so the companion can stop by itself (L3). A session it was given
 * is never ended by it: Claude Code's SessionEnd hook ends that one.
 */
import { beforeEach, describe, expect, test } from "bun:test";
import type { Server } from "../../src/cli/client.ts";
import { relay } from "../../src/cli/mcp.ts";
import { handler } from "../../src/server/http.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { T0 } from "../support.ts";

const URL_ = "http://127.0.0.1:1/w/projet-1";
let hub: Hub;

/** One companion, the same at each reach: its sessions can be read after the relay is gone. */
function companion(): Server {
  const handle = handler({
    hub,
    page: { html: "", build: "b", worker: "" },
    root: "/repo",
    siteDir: "/repo/site",
    prefix: "/w/projet-1",
  });
  return {
    url: URL_,
    links: "go",
    fetch: async (url, init) =>
      handle(new Request(url, { ...init, headers: { ...init?.headers, host: "127.0.0.1:1" } })),
  };
}

beforeEach(() => {
  hub = new Hub(memoryJournal(), () => new Date(T0));
});

const INITIALIZE = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2025-11-25", capabilities: {} },
};
const CALL = {
  jsonrpc: "2.0",
  id: 3,
  method: "tools/call",
  params: { name: "sideco_turn", arguments: { action: "changes" } },
};

async function* lines(messages: unknown[], hold?: Promise<void>): AsyncIterable<string> {
  for (const message of messages) yield JSON.stringify(message);
  if (hold) await hold;
}

function run(messages: unknown[], env: Record<string, string> = {}, stop?: AbortSignal): Promise<void> {
  // An input that never ends unless the relay is stopped: as a client that keeps stdin open.
  const hold = stop ? new Promise<void>(() => {}) : undefined;
  return relay(lines(messages, hold), {
    env,
    cwd: "/start",
    reach: async () => companion(),
    write: () => {},
    stop,
  });
}

const statuses = (): string[] => hub.workspace.sessions.map((s) => `${s.id.slice(0, 4)}:${s.status}`);

describe("the relay's own session (T567)", () => {
  test("is ended when the client closes stdin", async () => {
    await run([INITIALIZE, CALL]);
    expect(statuses()).toEqual(["mcp-:ended"]);
  });

  test("is ended when the relay is stopped by a signal, stdin still open", async () => {
    const stop = new AbortController();
    const running = run([INITIALIZE, CALL], {}, stop.signal);
    await Bun.sleep(50);
    expect(statuses()).toEqual(["mcp-:idle"]);
    stop.abort();
    await running;
    expect(statuses()).toEqual(["mcp-:ended"]);
  });

  test("is not opened, nor ended, when no tool was called", async () => {
    await run([INITIALIZE]);
    expect(statuses()).toEqual([]);
  });

  test("a session given by Claude Code or SIDECO_SESSION is left to its hook", async () => {
    await run([INITIALIZE, CALL], { CLAUDE_CODE_SESSION_ID: "claude-1" });
    await run([INITIALIZE, CALL], { SIDECO_SESSION: "given-2" });
    expect(statuses()).toEqual(["clau:idle", "give:idle"]);
  });
});
