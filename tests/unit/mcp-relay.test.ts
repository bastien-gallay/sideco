import { beforeEach, describe, expect, test } from "bun:test";
import type { Server } from "../../src/cli/client.ts";
import { lines, relay } from "../../src/cli/mcp.ts";
import { handler } from "../../src/server/http.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { TOOLS } from "../../src/server/mcp-tools.ts";
import { T0 } from "../support.ts";

const URL_ = "http://127.0.0.1:1/w/projet-1";
let reached: string[];
let sessions: string[];
let failNext: false | "refused" | "reset" | "cut";
let slow: Promise<void> | undefined;

/** A companion with no socket: its handler, behind a fetch that notes what the relay sends. */
function companion(): Server {
  const handle = handler({
    hub: new Hub(memoryJournal(), () => new Date(T0)),
    page: { html: "", build: "b", worker: "" },
    root: "/repo",
    siteDir: "/repo/site",
    prefix: "/w/projet-1",
  });
  return {
    url: URL_,
    links: "go",
    fetch: async (url, init) => {
      if (slow && String(init?.body).includes("tools/call")) await slow;
      const failing = failNext;
      failNext = false;
      // As Bun says them: refused, nothing was sent; reset, the companion may have run the call.
      if (failing === "refused")
        throw Object.assign(new Error("Unable to connect"), { code: "ECONNREFUSED" });
      if (failing === "reset") throw Object.assign(new Error("socket closed"), { code: "ECONNRESET" });
      // The calls relayed, not the end of the relay's own session at its close (T567).
      if (String(url).endsWith("/mcp"))
        sessions.push(new Headers(init?.headers).get("x-sideco-session") ?? "");
      if (failing === "cut")
        return new Response(new ReadableStream({ start: (c) => c.error(new Error("connection reset")) }));
      return handle(new Request(url, { ...init, headers: { ...init?.headers, host: "127.0.0.1:1" } }));
    },
  };
}

beforeEach(() => {
  reached = [];
  sessions = [];
  failNext = false;
  slow = undefined;
});

/**
 * The client's lines; a function in the list is run between two of them, once the relay has sent all it
 * took so far: the relay takes lines as they come, so the order of the list alone would say nothing.
 */
async function* from(messages: unknown[]): AsyncIterable<string> {
  for (const message of messages) {
    if (typeof message === "function") {
      await Bun.sleep(10);
      await message();
    } else yield typeof message === "string" ? message : JSON.stringify(message);
  }
}

async function run(
  messages: unknown[],
  env: Record<string, string | undefined> = {},
  rootsWaitMs?: number,
): Promise<
  {
    id?: unknown;
    method?: string;
    result?: Record<string, unknown>;
    error?: { code: number; message?: string };
  }[]
> {
  const written: string[] = [];
  await relay(from(messages), {
    env,
    cwd: "/start",
    reach: async (dir) => {
      reached.push(dir);
      return companion();
    },
    write: (line) => written.push(line),
    rootsWaitMs,
  });
  return written.map((line) => JSON.parse(line));
}

const INITIALIZE = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2025-11-25", capabilities: {} },
};
const INITIALIZED = { jsonrpc: "2.0", method: "notifications/initialized" };
const LIST = { jsonrpc: "2.0", id: 2, method: "tools/list" };

const CALL = {
  jsonrpc: "2.0",
  id: 3,
  method: "tools/call",
  params: { name: "sideco_turn", arguments: { action: "changes" } },
};

describe("sideco mcp, the stdio relay (T349)", () => {
  test("answers what needs no project itself, one line each; a notification gets none", async () => {
    const written = await run([INITIALIZE, INITIALIZED, LIST]);
    expect(written.map((m) => m.id)).toEqual([1, 2]);
    expect(written[0]?.result?.protocolVersion).toBe("2025-11-25");
    expect(written[1]?.result?.tools).toHaveLength(TOOLS.length);
    // Nothing is opened, nor created, before a tool call needs the project.
    expect(reached).toEqual([]);
  });

  test("relays a tool call to the companion of the project, and writes its answer", async () => {
    const written = await run([INITIALIZE, INITIALIZED, LIST, CALL]);
    expect(written.map((m) => m.id)).toEqual([1, 2, 3]);
    expect(written[2]?.result?.content).toBeDefined();
    expect(reached).toEqual(["/start"]);
  });

  test("the project is CLAUDE_PROJECT_DIR before the directory it started in", async () => {
    await run([CALL], { CLAUDE_PROJECT_DIR: "/projet" });
    expect(reached).toEqual(["/projet"]);
  });

  test("a client that offers roots is asked for them, and its first root names the project", async () => {
    const offering = {
      ...INITIALIZE,
      params: { protocolVersion: "2025-11-25", capabilities: { roots: {} } },
    };
    const roots = {
      jsonrpc: "2.0",
      id: "sideco-roots",
      result: { roots: [{ uri: "file:///racine", name: "racine" }] },
    };
    const written = await run([offering, INITIALIZED, LIST, roots, CALL]);
    expect(written.map((m) => m.method ?? m.id)).toEqual([1, "roots/list", 2, 3]);
    // The directory it started in is never opened: agy's order, tools/list before the roots come back.
    expect(reached).toEqual(["/racine"]);
  });

  test("a tool call that comes before the roots waits for them, and never opens the directory it started in", async () => {
    const offering = {
      ...INITIALIZE,
      params: { protocolVersion: "2025-11-25", capabilities: { roots: {} } },
    };
    const roots = { jsonrpc: "2.0", id: "sideco-roots", result: { roots: [{ uri: "file:///racine" }] } };
    const written = await run([offering, INITIALIZED, CALL, () => {}, roots]);
    expect(written.find((m) => m.id === 3)?.result).toBeDefined();
    expect(reached).toEqual(["/racine"]);
  });

  test("a tool call whose roots never come is refused, and opens nothing", async () => {
    const offering = {
      ...INITIALIZE,
      params: { protocolVersion: "2025-11-25", capabilities: { roots: {} } },
    };
    const later = { ...CALL, id: 4 };
    const started = Date.now();
    // The first call waits 300 ms for roots that never come; the second comes 350 ms in.
    const written = await run([offering, INITIALIZED, CALL, () => Bun.sleep(350), later], {}, 300);
    expect(written.find((m) => m.id === 3)?.error?.message).toContain("did not answer roots/list");
    // Once the wait ran out, the next call is refused at once, with the same words.
    expect(written.find((m) => m.id === 4)?.error?.message).toContain("did not answer roots/list");
    expect(Date.now() - started).toBeLessThan(600);
    expect(reached).toEqual([]);
  });

  test("a tool call that waits holds back nothing else: a ping is answered meanwhile", async () => {
    let release = () => {};
    slow = new Promise((resolve) => {
      release = resolve;
    });
    const ping = { jsonrpc: "2.0", id: 9, method: "ping" };
    const written = await run([CALL, ping, () => release()]);
    expect(written.map((m) => m.id)).toEqual([9, 3]);
  });

  test("an answer from the client it did not ask for gets no answer", async () => {
    expect(await run([{ jsonrpc: "2.0", id: 7, result: {} }])).toEqual([]);
  });

  test("a companion it cannot reach is said so, not taken for a call that may have run", async () => {
    const written: { error?: { message: string } }[] = [];
    await relay(from([CALL]), {
      env: {},
      cwd: "/start",
      reach: async () => {
        throw new Error("the companion did not start");
      },
      write: (line) => written.push(JSON.parse(line)),
    });
    expect(written[0]?.error?.message).toBe(
      "the companion could not be reached: the companion did not start",
    );
  });

  test("a client that offers no roots is not asked", async () => {
    const written = await run([INITIALIZE, INITIALIZED]);
    expect(written.some((m) => m.method === "roots/list")).toBe(false);
  });

  test("the session is SIDECO_SESSION, else CLAUDE_CODE_SESSION_ID, else the relay's own", async () => {
    await run([CALL], { SIDECO_SESSION: "s-sideco", CLAUDE_CODE_SESSION_ID: "s-claude" });
    await run([CALL], { CLAUDE_CODE_SESSION_ID: "s-claude" });
    await run([CALL, CALL]);
    expect(sessions.slice(0, 2)).toEqual(["s-sideco", "s-claude"]);
    expect(sessions[2]).toMatch(/^mcp-[0-9a-f]{8}$/);
    expect(sessions[3]).toBe(sessions[2] as string);
  });

  test("a companion that could not be reached is reached again, and the call sent again", async () => {
    const written = await run([CALL, () => (failNext = "refused"), CALL]);
    expect(written.map((m) => m.id)).toEqual([3, 3]);
    expect(reached).toEqual(["/start", "/start"]);
    expect(sessions).toHaveLength(2);
  });

  test("a connection lost before the answer replays a reading call, never one that may have written (T350)", async () => {
    const read = { ...CALL, params: { name: "sideco_boards", arguments: { action: "list" } } };
    const replayed = await run([read, () => (failNext = "reset"), read]);
    expect(replayed[1]?.result).toBeDefined();
    expect(sessions).toHaveLength(2);
    sessions = [];
    const written = await run([CALL, () => (failNext = "reset"), CALL]);
    expect(written[1]?.error?.message).toBe(
      "the connection to the companion broke before its answer: the call may have run; read the board before trying again",
    );
    expect(sessions).toHaveLength(1);
  });

  test("a call the companion answered, then cut, is never sent again: it may have run", async () => {
    const written = await run([CALL, () => (failNext = "cut"), CALL]);
    expect(written[1]?.error?.code).toBe(-32603);
    expect(sessions).toHaveLength(2);
    expect(reached).toEqual(["/start"]);
  });

  test("a line that is not JSON is answered with a parse error, and the relay goes on", async () => {
    const written = await run(["{nope", LIST]);
    expect(written[0]?.error?.code).toBe(-32700);
    expect(written[1]?.id).toBe(2);
  });

  test("passes the resources on to the companion, which alone knows the cards (T563)", async () => {
    const written = await run([
      INITIALIZE,
      INITIALIZED,
      { jsonrpc: "2.0", id: 4, method: "resources/list" },
      { jsonrpc: "2.0", id: 5, method: "resources/read", params: { uri: "sideco://E1/nulle" } },
    ]);
    expect(written[0]?.result?.capabilities).toEqual({ tools: {}, resources: { listChanged: true } });
    expect(written[1]?.result?.resources).toEqual([]);
    expect(written[2]?.error?.code).toBe(-32002);
    expect(reached).toEqual(["/start"]);
  });

  test("stdin is cut into lines, whatever the chunks", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of ['{"a":', '1}\n{"b"', ":2}\n", '{"c":3}'])
          controller.enqueue(encoder.encode(chunk));
        controller.close();
      },
    });
    const got: string[] = [];
    for await (const line of lines(stream)) got.push(line);
    expect(got).toEqual(['{"a":1}', '{"b":2}', '{"c":3}']);
  });
});
