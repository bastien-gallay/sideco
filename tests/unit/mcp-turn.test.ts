/**
 * sideco_turn's actions beyond changes (T351, ADR 0001): focus points at cards, pass hands the turn
 * to the human with one question, wait listens for the human's send, 150 s at most. They speak as
 * the command line does, and refuse in its words.
 */
import { beforeEach, describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import type { Actor } from "../../src/domain/events.ts";
import { findBoard } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { runTool, TOOLS } from "../../src/server/mcp-tools.ts";
import { WAIT_MS, waitMs } from "../../src/server/mcp-turn.ts";
import { T0 } from "../support.ts";

const SESSION = "s1";
let hub: Hub;

beforeEach(() => {
  hub = new Hub(memoryJournal(), () => new Date(T0));
  human('board new "Commande" --id commande\nadd event "Payée" --col 1\nadd command "Payer" --col 1');
});

const human = (script: string): void => {
  hub.dispatch(parseBatch(script, "commande").map(parseCommand), { actor: "human" as Actor });
};

const TURN = TOOLS.find((t) => t.name === "sideco_turn");
const turn = (args: Record<string, unknown>) => {
  if (!TURN) throw new Error("no sideco_turn");
  return runTool(TURN, { hub, session: SESSION }, args);
};
const board = () => findBoard(hub.workspace, "commande");

describe("sideco_turn", () => {
  test("lists its actions in its schema, with the words they take", () => {
    const schema = TURN?.inputSchema.properties as Record<string, { enum?: string[] }>;
    expect(schema.action?.enum).toEqual(["changes", "focus", "pass", "wait"]);
    expect(Object.keys(schema)).toEqual(expect.arrayContaining(["board", "cards", "why", "question"]));
  });

  test("focus points at cards, with why; without cards, clears the focus", async () => {
    const focused = await turn({ action: "focus", cards: ["E1", "C1"], why: "Qui paie ?" });
    expect(focused.isError).toBe(false);
    expect(focused.text).toMatch(/^ok \(seq \d+\)$/);
    expect(board()?.focus).toEqual({ ids: ["E1", "C1"], reason: "Qui paie ?" });
    await turn({ action: "focus" });
    expect(board()?.focus).toBeNull();
  });

  test("focus on a card that is not there is refused, in the command line's words", async () => {
    const refused = await turn({ action: "focus", cards: ["E9"] });
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain("E9");
  });

  test("pass hands the turn to the human with its question", async () => {
    const passed = await turn({ action: "pass", question: "Qui réserve le stock ?" });
    expect(passed.isError).toBe(false);
    expect(board()?.turn).toMatchObject({ to: "human", message: "Qui réserve le stock ?" });
  });

  test("wait gives the human's changes once they send", async () => {
    // The session follows the board, as reading it does; the page passes the turn to the agent.
    hub.dispatch([{ kind: "follow", boards: ["commande"] }], { actor: "agent", session: SESSION });
    const waiting = turn({ action: "wait" });
    human('rename E1 "Commande payée"\npass --to agent');
    const waited = await waiting;
    expect(waited.isError).toBe(false);
    expect(waited.text).toContain("Commande payée");
  });

  test("wait says so when the user sends without changing anything", async () => {
    hub.dispatch([{ kind: "follow", boards: ["commande"] }], { actor: "agent", session: SESSION });
    const waiting = turn({ action: "wait" });
    human("pass --to agent");
    const waited = await waiting;
    expect(waited.text).not.toBe("");
  });

  test("wait gives up within 150 s, and says to call it again", async () => {
    expect(WAIT_MS).toBe(150_000);
    const waited = await turn({ action: "wait", seconds: 0.05 });
    expect(waited.isError).toBe(false);
    expect(waited.text).toContain("no hand-over yet");
    expect(waited.text).toContain("wait");
  });

  test("wait never listens longer than 150 s, whatever it is asked", () => {
    expect(waitMs(undefined)).toBe(WAIT_MS);
    expect(waitMs(10_000)).toBe(WAIT_MS);
    expect(waitMs(2)).toBe(2_000);
    expect(waitMs(-5)).toBe(0);
  });
});
