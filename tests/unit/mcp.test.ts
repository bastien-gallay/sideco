import { beforeEach, describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { describeBoard, describeBoards, describeCard } from "../../src/domain/describe.ts";
import type { Actor } from "../../src/domain/events.ts";
import { findBoard, findSession } from "../../src/domain/workspace.ts";
import { type Handler, handler } from "../../src/server/http.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { T0 } from "../support.ts";

const BASE = "http://127.0.0.1:1";
const RELAY = "relais-1";
let hub: Hub;
let handle: Handler;
let held: Record<string, string>;

beforeEach(() => {
  hub = new Hub(memoryJournal(), () => new Date(T0));
  held = {};
  handle = handler({
    hub,
    page: { html: "", build: "b", worker: "" },
    root: "/repo",
    siteDir: "/repo/site",
    claim: (session) => held[session],
  });
  human(
    'board new "Passage de commande" --id commande\nadd event "Commande passée" --col 1\nadd command "Payer" --col 2',
  );
});

const human = (script: string): void => {
  hub.dispatch(parseBatch(script, "commande").map(parseCommand), { actor: "human" as Actor });
};

interface Answer {
  jsonrpc: string;
  id: unknown;
  result?: Record<string, unknown> & { content?: { type: string; text: string }[]; isError?: boolean };
  error?: { code: number; message: string };
}

async function rpc(body: unknown, session = RELAY): Promise<Response> {
  return handle(
    new Request(`${BASE}/mcp`, {
      method: "POST",
      headers: { host: "127.0.0.1:1", "content-type": "application/json", "x-sideco-session": session },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

let next = 0;
async function ask(method: string, params?: Record<string, unknown>, session?: string): Promise<Answer> {
  const response = await rpc({ jsonrpc: "2.0", id: ++next, method, params }, session);
  expect(response.status).toBe(200);
  return (await response.json()) as Answer;
}

/** A tool's text, as the client reads it. */
async function call(
  name: string,
  args: Record<string, unknown>,
  session?: string,
  meta?: Record<string, unknown>,
): Promise<{ text: string; isError: boolean }> {
  const answer = await ask(
    "tools/call",
    { name, arguments: args, ...(meta ? { _meta: meta } : {}) },
    session,
  );
  return {
    text: answer.result?.content?.map((c) => c.text).join("\n") ?? "",
    isError: answer.result?.isError === true,
  };
}

const board = () => findBoard(hub.workspace, "commande") ?? (undefined as never);

describe("the MCP dialogue (T349)", () => {
  test("initialize answers the version the client asks, when known, with the tools and resources capabilities", async () => {
    const answer = await ask("initialize", {
      protocolVersion: "2025-11-25",
      capabilities: { roots: { listChanged: true } },
      clientInfo: { name: "antigravity-client", version: "1.0.0" },
    });
    expect(answer.result?.protocolVersion).toBe("2025-11-25");
    expect(answer.result?.capabilities).toEqual({ tools: {}, resources: { listChanged: true } });
    expect(answer.result?.serverInfo).toMatchObject({ name: "sideco" });
  });

  test("initialize answers its own version to a version it does not know", async () => {
    const answer = await ask("initialize", { protocolVersion: "2099-01-01", capabilities: {} });
    expect(answer.result?.protocolVersion).toBe("2025-11-25");
  });

  test("a notification is taken without an answer", async () => {
    const response = await rpc({ jsonrpc: "2.0", method: "notifications/initialized" });
    expect(response.status).toBe(202);
    expect(await response.text()).toBe("");
  });

  test("a method it does not serve is refused as not found, as agy's server/discover expects", async () => {
    const answer = await ask("server/discover", { _meta: { protocolVersion: "2026-07-28" } });
    expect(answer.error?.code).toBe(-32601);
  });

  test("a body that is not JSON is a parse error", async () => {
    const answer = (await (await rpc("{nope")).json()) as Answer;
    expect(answer.error?.code).toBe(-32700);
    expect(answer.id).toBeNull();
  });

  test("a JSON body that is not one object is an invalid request, not a fault", async () => {
    for (const body of ["null", "42", "[]"]) {
      const answer = (await (await rpc(body)).json()) as Answer;
      expect(answer.error?.code).toBe(-32600);
    }
  });

  test("the route stays open past the idle timeout: a tool call may wait for the human (T351)", async () => {
    let kept = 0;
    await handle(
      new Request(`${BASE}/mcp`, {
        method: "POST",
        headers: { host: "127.0.0.1:1", "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
      }),
      () => kept++,
    );
    expect(kept).toBe(1);
  });

  test("ping answers empty", async () => {
    expect((await ask("ping")).result).toEqual({});
  });

  test("tools/list gives the six tools, each with an action", async () => {
    const tools = (await ask("tools/list")).result?.tools as {
      name: string;
      description: string;
      inputSchema: { type: string; properties: { action: { enum: string[] } }; required: string[] };
    }[];
    expect(tools.map((t) => t.name)).toEqual([
      "sideco_boards",
      "sideco_cards",
      "sideco_links",
      "sideco_notes",
      "sideco_batch",
      "sideco_turn",
    ]);
    for (const tool of tools) {
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.inputSchema.required).toContain("action");
      expect(tool.description.length).toBeGreaterThan(20);
    }
    expect(tools[0]?.inputSchema.properties.action.enum).toEqual([
      "list",
      "show",
      "find",
      "new",
      "rm",
      "origin",
      "hint",
      "view",
      "lane",
      "purpose",
      "folder",
      "axis",
      "colour",
      "retitle",
      "url",
      "open",
    ]);
    expect(tools[5]?.inputSchema.properties.action.enum).toEqual(["changes", "focus", "pass", "wait"]);
  });

  test("an unknown tool is an invalid request", async () => {
    expect((await ask("tools/call", { name: "sideco_nope", arguments: {} })).error?.code).toBe(-32602);
  });
});

describe("sideco_boards (T349)", () => {
  test("list says what `sideco boards` says", async () => {
    expect(await call("sideco_boards", { action: "list" })).toEqual({
      text: describeBoards(hub.workspace),
      isError: false,
    });
  });

  test("show gives a board as `sideco show` does, and the session now follows it", async () => {
    const shown = await call("sideco_boards", { action: "show", board: "commande" });
    expect(shown).toEqual({ text: describeBoard(board()), isError: false });
    expect(hub.workspace.follows[RELAY]).toContain("commande");
  });

  test("show takes a part of a board", async () => {
    const shown = await call("sideco_boards", { action: "show", board: "commande", col: 2, brief: true });
    expect(shown.text).toBe(describeBoard(board(), { col: 2, brief: true }));
  });

  test("show gives details whole, and a card's closed threads, when asked (T577)", async () => {
    const whole = await call("sideco_boards", { action: "show", board: "commande", details: true });
    expect(whole.text).toBe(describeBoard(board(), { details: true }));
    const card = await call("sideco_boards", { action: "show", card: "E1", resolved: true });
    expect(card.text).toBe(describeCard(board(), "E1", hub.workspace, true));
  });

  test("show tells an MCP client how to read the rest by the tool's arguments, and refuses what does not apply (T577)", async () => {
    await call("sideco_cards", { action: "detail", card: "E1", detail: "Résumé\nSuite" });
    const shown = (await call("sideco_boards", { action: "show", board: "commande" })).text;
    expect(shown).toContain("read it with show with the card, or all with show with details: true");
    expect(shown).not.toContain("--details");
    const refused = await call("sideco_boards", { action: "show", board: "commande", resolved: true });
    expect(refused).toEqual({ text: expect.stringContaining("resolved is for one card"), isError: true });
  });

  test("show gives one card, found on the board that holds it", async () => {
    expect((await call("sideco_boards", { action: "show", card: "E1" })).text).toBe(
      describeCard(board(), "E1"),
    );
  });

  test("find gives the cards holding every word", async () => {
    const found = await call("sideco_boards", { action: "find", words: "commande passée" });
    expect(found.isError).toBe(false);
    expect(found.text).toContain("E1");
    expect(found.text).not.toContain("C2");
  });

  test("a board that is not there is an error result that lists those that are", async () => {
    const shown = await call("sideco_boards", { action: "show", board: "nope" });
    expect(shown.isError).toBe(true);
    expect(shown.text).toContain("commande");
  });

  test("a card id it cannot read is refused, not taken for the whole board", async () => {
    const shown = await call("sideco_boards", { action: "show", card: "e1" });
    expect(shown.isError).toBe(true);
    expect(shown.text).toContain('no card "e1"');
  });

  test("an action the tool does not have is an error result naming those it has", async () => {
    const shown = await call("sideco_boards", { action: "drop" });
    expect(shown.isError).toBe(true);
    expect(shown.text).toContain("list, show, find");
  });
});

describe("sideco_turn and the human's changes (T349, D6, D7)", () => {
  test("a session that starts is not told what happened before it", async () => {
    expect((await call("sideco_turn", { action: "changes" })).text).toBe(
      "no change from the human since you last asked",
    );
    expect(findSession(hub.workspace, RELAY)).toBeDefined();
  });

  test("changes gives the human's edits once", async () => {
    await call("sideco_turn", { action: "changes" });
    human('rename E1 "Commande validée"');
    expect((await call("sideco_turn", { action: "changes" })).text).toContain(
      'E1 renamed "Commande passée" → "Commande validée"',
    );
    expect((await call("sideco_turn", { action: "changes" })).text).toBe(
      "no change from the human since you last asked",
    );
  });

  test("any other answer ends with the human's edits, framed as the hooks frame them, once", async () => {
    await call("sideco_boards", { action: "list" });
    human('rename E1 "Commande validée"');
    const listed = await call("sideco_boards", { action: "list" });
    expect(listed.text.startsWith(describeBoards(hub.workspace))).toBe(true);
    expect(listed.text).toContain("The user edited the Sideco board");
    expect(listed.text).toContain("Commande validée");
    // An MCP client may have no shell: it is told the tool that reads a board, not the command.
    expect(listed.text).toContain("`sideco_boards` with action show");
    expect(listed.text).not.toContain("sideco show BOARD");
    expect((await call("sideco_boards", { action: "list" })).text).toBe(describeBoards(hub.workspace));
  });

  test("agy's conversation id names the session, call by call, over the relay's own", async () => {
    const first = { "antigravity.google/conversation_id": "conv-a" };
    const second = { "antigravity.google/conversation_id": "conv-b" };
    await call("sideco_turn", { action: "changes" }, RELAY, first);
    await call("sideco_turn", { action: "changes" }, RELAY, second);
    human('rename E1 "Commande validée"');
    expect((await call("sideco_turn", { action: "changes" }, RELAY, first)).text).toContain(
      "Commande validée",
    );
    expect((await call("sideco_turn", { action: "changes" }, RELAY, second)).text).toContain(
      "Commande validée",
    );
    expect(findSession(hub.workspace, RELAY)).toBeUndefined();
  });

  test("a session another project holds is refused", async () => {
    held[RELAY] = "/other";
    const refused = await call("sideco_boards", { action: "list" });
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain("speaks for the project /other");
  });
});
