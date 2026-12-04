import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initRoot } from "../../src/cli/client.ts";
import { type Running, start } from "../../src/server/start.ts";

const MAIN = join(import.meta.dir, "..", "..", "src", "cli", "main.ts");
let running: Running | undefined;
afterEach(() => running?.stop());

/** A stdio MCP client: writes each message on a line of `sideco mcp`'s stdin, reads one answer per request. */
async function converse(cwd: string, messages: object[], env: Record<string, string> = {}) {
  const child = Bun.spawn([process.execPath, MAIN, "mcp"], {
    cwd,
    env: { ...process.env, CLAUDE_PROJECT_DIR: "", SIDECO_SESSION: "", CLAUDE_CODE_SESSION_ID: "", ...env },
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  });
  for (const message of messages) child.stdin.write(`${JSON.stringify(message)}\n`);
  await child.stdin.end();
  const out = await new Response(child.stdout).text();
  return {
    exitCode: await child.exited,
    answers: out
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l)),
  };
}

test("a stdio client talks to the project's companion through `sideco mcp` (T349)", async () => {
  const shop = initRoot(join(realpathSync(mkdtempSync(join(tmpdir(), "sideco-mcp-"))), "shop"));
  running = await start(shop, 0);
  await fetch(`${running.url}/api/commands`, {
    method: "POST",
    headers: { host: new URL(running.url).host, "content-type": "application/json" },
    body: JSON.stringify({
      actor: "human",
      commands: [{ kind: "create-board", board: "b", title: "Boutique", format: "kanban" }],
    }),
  });
  const { exitCode, answers } = await converse(
    shop,
    [
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-11-25", capabilities: {} },
      },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "sideco_boards", arguments: { action: "list" } },
      },
    ],
    { CLAUDE_CODE_SESSION_ID: "claude-1" },
  );
  expect(exitCode).toBe(0);
  expect(answers.map((a) => a.id)).toEqual([1, 2, 3]);
  expect(answers[0].result.serverInfo.name).toBe("sideco");
  const text = (id: number) => answers.find((a) => a.id === id).result.content[0].text;
  expect(text(3)).toBe('b  kanban  0 cards  "Boutique"');

  const sessions = (await (await fetch(`${running.url}/api/workspace`)).json()) as {
    sessions: { id: string }[];
  };
  expect(sessions.sessions.map((s) => s.id)).toContain("claude-1");

  // A writing tool through the relay answers what `sideco add` prints (T350).
  const wrote = await converse(shop, [
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-11-25", capabilities: {} },
    },
    {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "sideco_cards",
        arguments: { action: "add", type: "task", title: "Livrer", lane: "todo" },
      },
    },
  ]);
  expect(wrote.answers[1].result.content[0].text).toStartWith("T1");
});

test("an agent's main path stays in the tools: a board made, a card added and taken back, its address (T463)", async () => {
  const shop = initRoot(join(realpathSync(mkdtempSync(join(tmpdir(), "sideco-mcp-"))), "shop"));
  running = await start(shop, 0);
  const call = (id: number, name: string, args: Record<string, unknown>) => ({
    jsonrpc: "2.0",
    id,
    method: "tools/call",
    params: { name, arguments: args },
  });
  const { answers } = await converse(
    shop,
    [
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-11-25", capabilities: {} },
      },
      call(2, "sideco_boards", { action: "new", title: "Sprint", format: "kanban", id: "sprint" }),
      call(3, "sideco_cards", { action: "add", type: "task", title: "Livrer", lane: "todo" }),
      call(4, "sideco_cards", { action: "undo", board: "sprint" }),
      call(5, "sideco_boards", { action: "url", board: "sprint" }),
    ],
    { CLAUDE_CODE_SESSION_ID: "claude-1" },
  );
  const text = (id: number): string => answers.find((a) => a.id === id).result.content[0].text;
  expect(text(2)).toMatch(/^sprint \(http:\/\/.+\/go\/sprint\)$/);
  expect(text(3)).toStartWith("T1");
  expect(text(4)).toMatch(/^undid seq \d+: add task "Livrer"/);
  expect(text(5)).toMatch(/^http:\/\/127\.0\.0\.1:\d+.*\/go\/sprint$/);
  const ws = (await (await fetch(`${running.url}/api/workspace`)).json()) as {
    boards: { id: string; elements: unknown[] }[];
  };
  expect(ws.boards.find((b) => b.id === "sprint")?.elements).toEqual([]);
});
