import { beforeEach, describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { findBoard, findElement } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { readsOnly, runTool, TOOLS } from "../../src/server/mcp-tools.ts";
import { T0 } from "../support.ts";

const SESSION = "agent-1";
let hub: Hub;

beforeEach(() => {
  hub = new Hub(memoryJournal(), () => new Date(T0));
  hub.dispatch(
    parseBatch(
      'board new "Passage de commande" --id commande\nadd event "Commande passée" --col 1\nadd command "Payer" --col 2',
      "commande",
    ).map(parseCommand),
    { actor: "human" },
  );
});

/** A tool's answer, as the client reads it. */
function call(name: string, args: Record<string, unknown>) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new Error(`no tool ${name}`);
  return runTool(tool, { hub, session: SESSION }, args);
}

const board = () => {
  const found = findBoard(hub.workspace, "commande");
  if (!found) throw new Error("no board");
  return found;
};
const card = (id: string) => findElement(board(), id);

describe("the writing tools say what the command line says (T350)", () => {
  test("tools/list offers the six tools of ADR 0001, each action named as its command", () => {
    const actions = Object.fromEntries(
      TOOLS.map((t) => [t.name, (t.inputSchema.properties.action as { enum: string[] }).enum]),
    );
    expect(actions).toEqual({
      sideco_boards: [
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
      ],
      sideco_cards: [
        "add",
        "rename",
        "detail",
        "move",
        "copy",
        "rm",
        "done",
        "undone",
        "label",
        "unlabel",
        "move-col",
        "insert-col",
        "rm-col",
        "place",
        "placing",
        "attach",
        "detach",
        "retype",
        "gather",
        "ungather",
        "top",
        "undo",
        "redo",
      ],
      sideco_links: ["link", "unlink", "reverse", "relink"],
      sideco_notes: ["note", "reply", "resolve", "unresolve"],
      sideco_batch: ["apply"],
      sideco_turn: ["changes", "focus", "pass", "wait"],
    });
  });

  test("only the reading actions are replayed by the relay; (T350, T463)", () => {
    expect(readsOnly("sideco_boards", "show")).toBe(true);
    expect(readsOnly("sideco_boards", "new")).toBe(false);
  });

  test("no enum but on strings: Gemini refuses the others", () => {
    const enums: unknown[] = [];
    const walk = (schema: unknown): void => {
      if (typeof schema !== "object" || schema === null) return;
      const s = schema as Record<string, unknown>;
      if (s.enum) enums.push(s.type);
      for (const value of Object.values(s)) walk(value);
    };
    for (const tool of TOOLS) walk(tool.inputSchema);
    expect(enums.length).toBeGreaterThan(0);
    expect(new Set(enums)).toEqual(new Set(["string"]));
  });

  test("add answers the id it minted, as `sideco add` prints it, and the card is there as the agent's", async () => {
    const added = await call("sideco_cards", {
      action: "add",
      type: "policy",
      title: "Réserver le stock",
      col: 2,
      from: "E1",
      edge: "puis",
      detail: "Dès la commande",
    });
    expect(added).toEqual({ text: "R1", isError: false });
    expect(card("R1")).toMatchObject({ label: "Réserver le stock", col: 2, detail: "Dès la commande" });
    expect(board().edges.some((l) => l.src === "E1" && l.dst === "R1" && l.label === "puis")).toBe(true);
    expect(hub.events.at(-1)).toMatchObject({ actor: "agent", session: SESSION });
  });

  test("sideco_boards: new on a card, origin set and cleared, never cleared by a card left out (S13)", async () => {
    expect(
      (await call("sideco_boards", { action: "new", title: "Détail", format: "flow", card: "E1" })).isError,
    ).toBe(false);
    expect(findBoard(hub.workspace, "detail")?.origin).toBe("E1");
    expect((await call("sideco_boards", { action: "origin", board: "detail" })).isError).toBe(true);
    expect(findBoard(hub.workspace, "detail")?.origin).toBe("E1");
    await call("sideco_boards", { action: "origin", board: "detail", clear: true });
    expect(findBoard(hub.workspace, "detail")?.origin).toBeUndefined();
    await call("sideco_boards", { action: "origin", board: "detail", card: "E1" });
    expect(findBoard(hub.workspace, "detail")?.origin).toBe("E1");
  });

  test("a card's own board is found: no board needed when the card says it", async () => {
    hub.dispatch([parseCommand({ kind: "create-board", board: "autre", title: "Autre", format: "flow" })], {
      actor: "human",
    });
    expect(await call("sideco_cards", { action: "rename", card: "C1", title: "Régler" })).toEqual({
      text: `ok (seq ${hub.workspace.seq})`,
      isError: false,
    });
    expect(card("C1")?.label).toBe("Régler");
    expect((await call("sideco_cards", { action: "add", type: "event", title: "X" })).text).toContain(
      "which board?",
    );
  });

  test("detail, move, done, undone, label, unlabel, rm act as their commands do", async () => {
    await call("sideco_cards", { action: "detail", card: "E1", detail: "Le client valide" });
    await call("sideco_cards", { action: "move", card: "E1", col: 3 });
    await call("sideco_cards", { action: "done", card: "E1" });
    await call("sideco_cards", { action: "label", card: "E1", labels: ["type:bug"] });
    expect(card("E1")).toMatchObject({
      detail: "Le client valide",
      col: 3,
      done: true,
      labels: ["type:bug"],
    });
    await call("sideco_cards", { action: "undone", card: "E1" });
    await call("sideco_cards", { action: "unlabel", card: "E1", labels: ["type:bug"] });
    expect(card("E1")?.done).toBeFalsy();
    expect(card("E1")?.labels ?? []).toEqual([]);
    await call("sideco_cards", { action: "rm", card: "E1" });
    expect(card("E1")).toBeUndefined();
  });

  test("a refusal names the tool's own words, not the wire's", async () => {
    const refused = await call("sideco_cards", { action: "rename", card: "E1" });
    expect(refused).toEqual({ text: "`title` must be a string", isError: true });
    expect((await call("sideco_cards", { action: "rename", card: "nope", title: "x" })).text).toContain(
      "`card`",
    );
  });

  test("links: link, relink, reverse, unlink", async () => {
    await call("sideco_cards", { action: "add", type: "event", title: "Commande payée", col: 3 });
    expect(
      (await call("sideco_links", { action: "link", src: "E1", dst: "C1", label: "puis" })).isError,
    ).toBe(false);
    await call("sideco_links", { action: "relink", src: "E1", dst: "C1", to: "E2" });
    expect(board().edges.map((l) => [l.src, l.dst, l.label])).toContainEqual(["E1", "E2", "puis"]);
    await call("sideco_links", { action: "reverse", src: "E1", dst: "E2" });
    expect(board().edges.map((l) => [l.src, l.dst])).toContainEqual(["E2", "E1"]);
    await call("sideco_links", { action: "relink", src: "E2", dst: "E1", from: "C1" });
    expect(board().edges.map((l) => [l.src, l.dst])).toContainEqual(["C1", "E1"]);
    await call("sideco_links", { action: "unlink", src: "C1", dst: "E1" });
    expect(board().edges).toEqual([]);
    expect((await call("sideco_links", { action: "relink", src: "E1", dst: "C1" })).text).toBe(
      "relink moves one end: give from (the new start) or to (the new arrow), not both",
    );
  });

  test("notes: note on a card, reply, resolve; the note's board is found from its id", async () => {
    const opened = await call("sideco_notes", { action: "note", text: "Qui paie ?", card: "C1" });
    expect(opened).toEqual({ text: "N1", isError: false });
    expect((await call("sideco_notes", { action: "reply", note: "N1", text: "Le client" })).text).toBe("N2");
    await call("sideco_notes", { action: "resolve", note: "N1" });
    expect(board().notes.find((n) => n.id === "N1")).toMatchObject({ target: "C1", resolved: true });
  });

  test("notes: resolve with all closes every open thread of the board (T618)", async () => {
    await call("sideco_notes", { action: "note", text: "Qui paie ?", card: "C1" });
    await call("sideco_notes", { action: "note", text: "Et le stock ?", board: "commande" });
    expect(await call("sideco_notes", { action: "resolve", all: true, board: "commande" })).toMatchObject({
      isError: false,
    });
    expect(board().notes.map((n) => n.resolved)).toEqual([true, true]);
    expect((await call("sideco_notes", { action: "resolve", all: true, note: "N1" })).text).toBe(
      "resolve takes a note or all, not both",
    );
  });
});

describe("a timeline's columns and a diagram laid out by hand, through sideco_cards (T665)", () => {
  test("insert-col makes room at a column, rm-col takes an empty one away", async () => {
    expect((await call("sideco_cards", { action: "insert-col", board: "commande", col: 2 })).isError).toBe(
      false,
    );
    expect(card("C1")?.col).toBe(3);
    expect((await call("sideco_cards", { action: "rm-col", board: "commande", col: 2 })).isError).toBe(false);
    expect(card("C1")?.col).toBe(2);
    // In the tool's words, not the wire's.
    expect((await call("sideco_cards", { action: "insert-col", board: "commande" })).text).toContain("`col`");
  });

  test("placing hand lays a diagram out by hand, and place sets a card there; anything but hand or auto is refused", async () => {
    await call("sideco_boards", { action: "new", title: "Flux", format: "flow", id: "flux" });
    await call("sideco_cards", { action: "add", board: "flux", type: "action", title: "Faire" });
    expect((await call("sideco_cards", { action: "placing", board: "flux", placing: "hand" })).isError).toBe(
      false,
    );
    expect(findBoard(hub.workspace, "flux")?.byHand).toBe(true);
    expect(
      (await call("sideco_cards", { action: "place", board: "flux", card: "F1", x: 40, y: 80 })).isError,
    ).toBe(false);
    expect(findElement(findBoard(hub.workspace, "flux") ?? board(), "F1")?.at).toEqual({ x: 40, y: 80 });
    expect(
      (await call("sideco_cards", { action: "placing", board: "flux", placing: "sometimes" })).text,
    ).toBe("`placing` must be hand or auto");
  });

  test("a refusal names the tool's argument: card for place, col and to_col for move-col", async () => {
    await call("sideco_boards", { action: "new", title: "Flux", format: "flow", id: "flux" });
    expect((await call("sideco_cards", { action: "place", board: "flux", x: 1, y: 2 })).text).toStartWith(
      "`card`",
    );
    expect(
      (await call("sideco_cards", { action: "move-col", board: "commande", to_col: 1 })).text,
    ).toStartWith("`col`");
    expect((await call("sideco_cards", { action: "move-col", board: "commande", col: 2 })).text).toStartWith(
      "`to_col`",
    );
  });

  test("sideco_batch runs them too: a card added, the diagram laid out by hand, the card placed by its @name", async () => {
    await call("sideco_boards", { action: "new", title: "Flux", format: "flow", id: "flux" });
    const applied = await call("sideco_batch", {
      action: "apply",
      board: "flux",
      actions: [
        { tool: "cards", action: "add", type: "action", title: "Faire", alias: "faire" },
        { tool: "cards", action: "placing", placing: "hand" },
        { tool: "cards", action: "place", card: "@faire", x: 40, y: 80 },
      ],
    });
    expect(applied.isError).toBe(false);
    expect(findElement(findBoard(hub.workspace, "flux") ?? board(), "F1")?.at).toEqual({ x: 40, y: 80 });
    const columns = await call("sideco_batch", {
      action: "apply",
      board: "commande",
      actions: [{ tool: "cards", action: "insert-col", col: 1 }],
    });
    expect(columns.isError).toBe(false);
    expect(card("E1")?.col).toBe(2);
  });
});

describe("sideco_batch: typed actions, all or nothing (T350)", () => {
  test("ids in order, @names for what an earlier action added, as `sideco apply` says it", async () => {
    const applied = await call("sideco_batch", {
      action: "apply",
      board: "commande",
      actions: [
        { tool: "cards", action: "add", type: "event", title: "Commande payée", col: 3, alias: "payee" },
        { tool: "links", action: "link", src: "C1", dst: "@payee" },
        { tool: "notes", action: "note", text: "Et le remboursement ?", card: "@payee" },
        { tool: "cards", action: "done", card: "E1" },
      ],
    });
    expect(applied).toEqual({ text: `applied 4 commands (seq ${hub.workspace.seq}): E2 N1`, isError: false });
    expect(board().edges.map((l) => [l.src, l.dst])).toContainEqual(["C1", "E2"]);
  });

  test("with several boards, an action on an @name is on the board of the action before it", async () => {
    hub.dispatch([parseCommand({ kind: "create-board", board: "autre", title: "Autre", format: "flow" })], {
      actor: "human",
    });
    const applied = await call("sideco_batch", {
      action: "apply",
      actions: [
        { tool: "cards", action: "add", type: "event", title: "Commande payée", from: "C1", alias: "payee" },
        { tool: "notes", action: "note", text: "Et le remboursement ?", card: "@payee" },
      ],
    });
    expect(applied.isError).toBe(false);
    expect(board().notes.map((n) => n.target)).toEqual(["E2"]);
  });

  test("one bad action and nothing is applied; the refusal names the action", async () => {
    const seq = hub.workspace.seq;
    const refused = await call("sideco_batch", {
      action: "apply",
      actions: [
        { tool: "cards", action: "add", type: "event", title: "Commande payée", col: 3 },
        { tool: "links", action: "link", src: "C1", dst: "E9" },
      ],
    });
    expect(refused.isError).toBe(true);
    expect(refused.text).toStartWith("action 2: ");
    expect(hub.workspace.seq).toBe(seq);
  });

  test("a field refused in a batch is named in the words of its tool", async () => {
    const refused = await call("sideco_batch", {
      action: "apply",
      actions: [{ tool: "cards", action: "rename", card: "E1" }],
    });
    expect(refused).toEqual({ text: "action 1: `title` must be a string", isError: true });
  });

  test("an action no tool has, or no actions at all, is refused in words", async () => {
    expect((await call("sideco_batch", { action: "apply", actions: [] })).text).toBe(
      "apply needs actions: a list of {tool, action, …}, tool cards, links, notes",
    );
    expect(
      (await call("sideco_batch", { action: "apply", actions: [{ tool: "turn", action: "pass" }] })).text,
    ).toBe('action 1: no tool "turn" in a batch: cards, links, notes');
    expect(
      (await call("sideco_batch", { action: "apply", actions: [{ tool: "cards", action: "fly" }] })).text,
    ).toBe(
      'action 1: cards has no action "fly": add, rename, detail, move, copy, rm, done, undone, label, unlabel, move-col, insert-col, rm-col, place, placing, attach, detach, retype, gather, ungather, top',
    );
  });
});

describe("moving and copying cards to another board (T399)", () => {
  beforeEach(() => {
    hub.dispatch(
      [parseCommand({ kind: "create-board", board: "suite", title: "Suite", format: "event-storming" })],
      { actor: "human" },
    );
  });
  const on = (id: string, holder: string) => {
    const found = findBoard(hub.workspace, holder);
    return found ? findElement(found, id) : undefined;
  };

  test("move with to_board sends the cards there under their ids, as `sideco move --to-board`", async () => {
    const moved = await call("sideco_cards", { action: "move", card: "E1", to_board: "suite" });
    expect(moved).toEqual({ text: `ok (seq ${hub.workspace.seq})`, isError: false });
    expect(on("E1", "suite")?.label).toBe("Commande passée");
    expect(on("E1", "commande")).toBeUndefined();
  });

  test("copy leaves the cards and answers each copy, then the links left, as `sideco copy`", async () => {
    hub.dispatch([parseCommand({ kind: "link", board: "commande", src: "E1", dst: "C1" })], {
      actor: "human",
    });
    const copied = await call("sideco_cards", { action: "copy", cards: ["C1"], to_board: "suite" });
    expect(copied.isError).toBe(false);
    expect(copied.text).toMatch(/^copied C1 → C\d+\n1 link to a card not copied was left$/);
    expect(on("C1", "commande")?.label).toBe("Payer");
    expect(findBoard(hub.workspace, "suite")?.elements.map((e) => e.label)).toEqual(["Payer"]);
  });

  test("several cards at once; the board is the first card's; copy without to_board is refused", async () => {
    expect(
      (await call("sideco_cards", { action: "move", cards: ["E1", "C1"], to_board: "suite" })).isError,
    ).toBe(false);
    expect(findBoard(hub.workspace, "suite")?.elements.map((e) => e.id)).toEqual(["E1", "C1"]);
    const refused = await call("sideco_cards", { action: "copy", card: "E1" });
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain("to_board");
  });

  test("move with to_new_board makes a board of the same workshop for them; one undo takes it all back (T366)", async () => {
    const moved = await call("sideco_cards", { action: "move", cards: ["E1", "C1"], to_new_board: "Suite" });
    // The id `suite` is taken: the next free one.
    expect(moved).toEqual({ text: "moved E1, C1 to the new board suite-2 (event-storming)", isError: false });
    const made = findBoard(hub.workspace, "suite-2");
    expect(made?.format).toBe("event-storming");
    expect(made?.elements.map((e) => e.id)).toEqual(["E1", "C1"]);
    expect(on("E1", "commande")).toBeUndefined();
    expect((await call("sideco_cards", { action: "undo", board: "commande" })).isError).toBe(false);
    expect(findBoard(hub.workspace, "suite-2")).toBeUndefined();
    expect(on("E1", "commande")?.label).toBe("Commande passée");
    const both = await call("sideco_cards", {
      action: "move",
      card: "E1",
      to_new_board: "X",
      to_board: "suite",
    });
    expect(both).toEqual({ text: "to_new_board takes neither lane nor to_board", isError: true });
    const batched = await call("sideco_batch", {
      action: "apply",
      actions: [{ tool: "cards", action: "move", card: "E1", to_new_board: "X" }],
    });
    expect(batched.text).toContain("move to a new board runs alone: not in a batch");
  });

  test("in a batch, copy and move to another board run as the others do", async () => {
    const applied = await call("sideco_batch", {
      action: "apply",
      actions: [
        { tool: "cards", action: "copy", card: "E1", to_board: "suite" },
        { tool: "cards", action: "move", card: "C1", to_board: "suite" },
      ],
    });
    expect(applied.isError).toBe(false);
    expect(on("C1", "suite")).toBeDefined();
    expect(on("E1", "commande")).toBeDefined();
  });
});
