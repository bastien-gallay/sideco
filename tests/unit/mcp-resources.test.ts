import { beforeEach, describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { describeCard } from "../../src/domain/describe.ts";
import type { Actor } from "../../src/domain/events.ts";
import { findBoard } from "../../src/domain/workspace.ts";
import { type Handler, handler } from "../../src/server/http.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { T0 } from "../support.ts";

let hub: Hub;
let handle: Handler;

beforeEach(() => {
  hub = new Hub(memoryJournal(), () => new Date(T0));
  handle = handler({
    hub,
    page: { html: "", build: "b", worker: "" },
    root: "/repo",
    siteDir: "/repo/site",
  });
  hub.dispatch(
    parseBatch(
      'board new "Passage de commande" --id commande\nadd event "Commande passée" --col 1\nadd command "Payer" --col 2\ndetail E1 "Le client a validé son panier."',
      "commande",
    ).map(parseCommand),
    { actor: "human" as Actor },
  );
});

interface Answer {
  id: unknown;
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
}

let next = 0;
async function ask(method: string, params?: Record<string, unknown>): Promise<Answer> {
  const response = await handle(
    new Request("http://127.0.0.1:1/mcp", {
      method: "POST",
      headers: { host: "127.0.0.1:1", "content-type": "application/json", "x-sideco-session": "s1" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++next, method, params }),
    }),
  );
  return (await response.json()) as Answer;
}

describe("the cards as MCP resources, for an agent's @ (T563)", () => {
  test("initialize says the server has resources, and tells when their list changes", async () => {
    const { result } = await ask("initialize", { protocolVersion: "2025-11-25", capabilities: {} });
    expect(result?.capabilities).toEqual({ tools: {}, resources: { listChanged: true } });
  });

  test("resources/list gives each card: its id first in the address and in the description, which also says its title", async () => {
    const { result } = await ask("resources/list");
    expect(result?.resources).toEqual([
      {
        uri: "sideco://E1/commande",
        name: "E1 Commande passée",
        title: "E1 Commande passée",
        description: "E1 Commande passée · Passage de commande",
        mimeType: "text/plain",
      },
      {
        uri: "sideco://C1/commande",
        name: "C1 Payer",
        title: "C1 Payer",
        description: "C1 Payer · Passage de commande",
        mimeType: "text/plain",
      },
    ]);
  });

  test("resources/read gives the card as `sideco show ID --resolved` does: detail, links, threads, closed ones whole", async () => {
    hub.dispatch(parseBatch('note "Réglée ?" --on E1\nresolve N1', "commande").map(parseCommand), {
      actor: "human" as Actor,
    });
    const { result } = await ask("resources/read", { uri: "sideco://E1/commande" });
    const board = findBoard(hub.workspace, "commande");
    if (!board) throw new Error("no board");
    expect(result?.contents).toEqual([
      {
        uri: "sideco://E1/commande",
        mimeType: "text/plain",
        text: describeCard(board, "E1", hub.workspace, true),
      },
    ]);
    expect(JSON.stringify(result?.contents)).toContain("Réglée ? (resolved)");
  });

  test("an address that names no card is said so, as the protocol asks", async () => {
    for (const uri of ["sideco://E9/commande", "sideco://E1/nulle", "file:///etc/hosts", 3]) {
      const { error } = await ask("resources/read", { uri });
      expect(error?.code).toBe(-32002);
      expect(error?.message).toContain("no card");
    }
  });

  test("only the open cards are listed: done is a mark here, the last lane on a kanban (D29)", async () => {
    const human = (script: string, board: string): void => {
      hub.dispatch(parseBatch(script, board).map(parseCommand), { actor: "human" as Actor });
    };
    human("done E1", "commande");
    human(
      'board new "Suivi" --format kanban --id suivi\nadd task "Faite" --lane done\nadd task "À faire" --lane todo',
      "suivi",
    );
    const { result } = await ask("resources/list");
    const uris = ((result?.resources ?? []) as { uri: string }[]).map((r) => r.uri);
    expect(uris).toEqual(["sideco://C1/commande", "sideco://T2/suivi"]);
    // A done card is still read at its address.
    expect((await ask("resources/read", { uri: "sideco://E1/commande" })).result?.contents).toBeDefined();
  });

  test("a board with no done lane and no mark, a flow, lists every card", async () => {
    hub.dispatch(
      parseBatch(
        'board new "Parcours" --format flow --id parcours\nadd step "Un"\nadd step "Deux"',
        "parcours",
      ).map(parseCommand),
      { actor: "human" as Actor },
    );
    const { result } = await ask("resources/list");
    const uris = ((result?.resources ?? []) as { uri: string }[]).map((r) => r.uri);
    expect(uris.filter((u) => u.endsWith("/parcours"))).toHaveLength(2);
  });
});
