/**
 * The actions of an agent's main path, through the MCP tools rather than the shell (T463):
 * sideco_boards makes, removes and retitles a board, says its address and shows the page;
 * sideco_cards retypes a card and takes back or puts back the agent's own last gesture.
 */
import { beforeEach, describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { type Board, findBoard, findElement } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { type PageAt, readsOnly, runTool, TOOLS } from "../../src/server/mcp-tools.ts";
import { T0 } from "../support.ts";

const SESSION = "agent-1";
const ORIGIN = "http://127.0.0.1:1/w/shop-1";
let hub: Hub;
let shown: string[];
let page: PageAt;

beforeEach(() => {
  hub = new Hub(memoryJournal(), () => new Date(T0));
  hub.dispatch(
    parseBatch('board new "Sprint" --format kanban --id sprint\nadd task "Brancher la banque"', "sprint").map(
      parseCommand,
    ),
    { actor: "human" },
  );
  shown = [];
  page = {
    origin: ORIGIN,
    show: async (address) => {
      shown.push(address);
      return true;
    },
  };
});

/** The sprint board as it stands. */
function sprint(): Board {
  const board = findBoard(hub.workspace, "sprint");
  if (!board) throw new Error("no sprint");
  return board;
}

function call(name: string, args: Record<string, unknown>) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new Error(`no tool ${name}`);
  return runTool(tool, { hub, session: SESSION, page }, args);
}

describe("sideco_boards writes the boards as the command line does (T463)", () => {
  test("new makes a board and answers its id and address; rm removes it", async () => {
    const made = await call("sideco_boards", {
      action: "new",
      title: "Rétro du lot",
      format: "retro",
      id: "retro",
    });
    expect(made).toEqual({ text: `retro (${ORIGIN}/go/retro)`, isError: false });
    expect(findBoard(hub.workspace, "retro")?.format).toBe("retro");
    expect(await call("sideco_boards", { action: "rm", board: "retro" })).toEqual({
      text: "removed board retro",
      isError: false,
    });
    expect(findBoard(hub.workspace, "retro")).toBeUndefined();
  });

  test("new without a title is refused in words", async () => {
    const refused = await call("sideco_boards", { action: "new" });
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain("title");
  });

  test("purpose and folder set a board's question and folder, clear takes them away (T663)", async () => {
    const boards = (args: Record<string, unknown>) => call("sideco_boards", { board: "sprint", ...args });
    expect((await boards({ action: "purpose", purpose: "Que livrer ?" })).isError).toBe(false);
    expect((await boards({ action: "folder", folder: "orga" })).isError).toBe(false);
    expect(sprint()).toMatchObject({ purpose: "Que livrer ?", folder: "orga" });
    await boards({ action: "purpose", clear: true });
    await boards({ action: "folder", clear: true });
    expect(sprint().purpose).toBeUndefined();
    expect(sprint().folder).toBeUndefined();
    // A value and clear at once: refused, never one silently dropped.
    const both = await boards({ action: "purpose", purpose: "Que livrer ?", clear: true });
    expect(both).toEqual({ text: "purpose and clear: one of them, not both", isError: true });
    // "" as on the shell: a hint given empty goes.
    await boards({ action: "hint", lane: "doing", hint: "En cours" });
    expect((await boards({ action: "hint", lane: "doing", hint: "" })).isError).toBe(false);
    expect(sprint().hints?.doing).toBeUndefined();
    // Never taken away by omission.
    expect((await boards({ action: "purpose" })).text).toContain(
      "purpose needs the question the board answers",
    );
  });

  test("axis names an axis of a sort and its ends; colour gives a key its colour on every board (T663)", async () => {
    await call("sideco_boards", { action: "new", title: "Tri", format: "impact-effort", id: "tri" });
    const named = await call("sideco_boards", {
      action: "axis",
      board: "tri",
      axis: "x",
      name: "Coût",
      low: "Bas",
      high: "Haut",
    });
    expect(named.isError).toBe(false);
    expect(findBoard(hub.workspace, "tri")?.axes?.x).toMatchObject({
      label: "Coût",
      low: "Bas",
      high: "Haut",
    });
    expect(
      (await call("sideco_boards", { action: "axis", board: "tri", axis: "z", name: "Non" })).text,
    ).toContain("x or y");
    // As on the shell: an end given empty, the workshop's word; a name given empty, the workshop's name.
    await call("sideco_boards", { action: "axis", board: "tri", axis: "x", name: "Coût", low: "" });
    expect(findBoard(hub.workspace, "tri")?.axes?.x).toEqual({ label: "Coût", high: "Haut" });
    await call("sideco_boards", { action: "axis", board: "tri", axis: "x", name: "" });
    expect(findBoard(hub.workspace, "tri")?.axes?.x).toBeUndefined();
    expect((await call("sideco_boards", { action: "colour", key: "@", colour: "teal" })).isError).toBe(false);
    expect(hub.workspace.colours).toEqual({ assignee: "teal" });
    await call("sideco_boards", { action: "colour", key: "@", colour: "auto" });
    expect(hub.workspace.colours).toEqual({});
  });

  test("lane adds, renames, moves and removes a lane, one gesture a call (T664)", async () => {
    const lane = (args: Record<string, unknown>) =>
      call("sideco_boards", { action: "lane", board: "sprint", ...args });
    expect((await lane({ name: "Bloqué", before: "done" })).isError).toBe(false);
    const added = Object.keys(sprint().lanes ?? {}).find((id) => sprint().lanes?.[id] === "Bloqué");
    expect(added).toBeDefined();
    expect((await call("sideco_boards", { action: "show", board: "sprint", brief: true })).text).toMatch(
      /lane doing[^\n]*\nlane \S+ \(Bloqué\)\nlane done/,
    );
    expect((await lane({ lane: "todo", name: "À faire" })).isError).toBe(false);
    expect(sprint().lanes?.todo).toBe("À faire");
    expect((await lane({ lane: added, before: "todo" })).isError).toBe(false);
    expect((await call("sideco_boards", { action: "show", board: "sprint", brief: true })).text).toMatch(
      /lane \S+ \(Bloqué\)\nlane todo/,
    );
    expect((await lane({ lane: added, remove: true })).isError).toBe(false);
    expect(sprint().lanes?.[added ?? ""]).toBeUndefined();
    // One gesture a call: a rename and a move at once are refused, not guessed.
    expect((await lane({ lane: "todo", name: "X", before: "done" })).text).toContain("one of name");
    expect((await lane({})).text).toContain("lane needs a name");
    // Never guessed: an empty lane, an empty name, a remove with no lane.
    expect((await lane({ lane: "", name: "X" })).text).toContain("lane is never empty");
    expect((await lane({ lane: "todo", name: "" })).text).toContain("name is never empty");
    expect((await lane({ remove: true })).text).toContain("remove needs the lane it removes");
    expect((await lane({ name: "X", before: "" })).text).toContain("leave before out");
    expect((await lane({ lane: "todo" })).text).toContain("one of name");
    // A lane that holds cards stays, as on the shell.
    expect((await lane({ lane: "todo", remove: true })).text).toContain("still has 1 card");
  });

  test("a story map's versions are lanes: one added or moved to the end stays above To sort (T664)", async () => {
    await call("sideco_boards", { action: "new", title: "Carte", format: "story-map", id: "carte" });
    const lane = (args: Record<string, unknown>) =>
      call("sideco_boards", { action: "lane", board: "carte", ...args });
    expect((await lane({ name: "Lot 1" })).isError).toBe(false);
    expect((await lane({ name: "Lot 2" })).isError).toBe(false);
    const shown = async () => (await call("sideco_boards", { action: "show", board: "carte" })).text;
    expect(await shown()).toContain('lanes: lane-1 "Lot 1", lane-2 "Lot 2", to-sort "To sort"');
    expect((await lane({ lane: "lane-1", before: "" })).isError).toBe(false);
    expect(await shown()).toContain('lanes: lane-2 "Lot 2", lane-1 "Lot 1", to-sort "To sort"');
  });

  test("a retro renames its columns; a workshop without its own lanes refuses them (T664)", async () => {
    await call("sideco_boards", { action: "new", title: "Rétro", format: "retro", id: "retro" });
    expect(
      (await call("sideco_boards", { action: "lane", board: "retro", lane: "keep", name: "On garde tout" }))
        .isError,
    ).toBe(false);
    expect(findBoard(hub.workspace, "retro")?.lanes?.keep).toBe("On garde tout");
    await call("sideco_boards", { action: "new", title: "Flux", format: "event-storming", id: "flux" });
    const refused = await call("sideco_boards", { action: "lane", board: "flux", name: "Couloir" });
    expect(refused.isError).toBe(true);
  });

  test("retitle gives a board another title, its id kept", async () => {
    expect(
      (await call("sideco_boards", { action: "retitle", board: "sprint", title: "Lot 2" })).isError,
    ).toBe(false);
    expect(findBoard(hub.workspace, "sprint")?.title).toBe("Lot 2");
  });

  test("hint describes a lane, a story map's version as a kanban's column, and show reads it (T637)", async () => {
    expect(
      (await call("sideco_boards", { action: "hint", board: "sprint", lane: "doing", hint: "En cours" }))
        .isError,
    ).toBe(false);
    expect(sprint().hints?.doing).toBe("En cours");
    expect((await call("sideco_boards", { action: "show", board: "sprint" })).text).toContain("En cours");
    const refused = await call("sideco_boards", { action: "hint", board: "sprint" });
    expect(refused).toEqual({
      text: "hint needs the lane it describes, by its id (see show)",
      isError: true,
    });
    // Never cleared by omission: without its text the call is refused, and the description stays.
    expect((await call("sideco_boards", { action: "hint", board: "sprint", lane: "doing" })).isError).toBe(
      true,
    );
    expect(sprint().hints?.doing).toBe("En cours");
    expect(
      (await call("sideco_boards", { action: "hint", board: "sprint", lane: "doing", clear: true })).isError,
    ).toBe(false);
    expect(sprint().hints?.doing).toBeUndefined();
  });

  test("view folds a kanban's tasks under their story, or lays its cards out plain, as `sideco view` (T589)", async () => {
    expect((await call("sideco_boards", { action: "view", board: "sprint", view: "folded" })).isError).toBe(
      false,
    );
    expect(sprint().view).toBe("folded");
    expect((await call("sideco_boards", { action: "view", board: "sprint", view: "plain" })).isError).toBe(
      false,
    );
    expect(sprint().view).toBeUndefined();
    expect(await call("sideco_boards", { action: "view", board: "sprint" })).toEqual({
      text: "view needs folded or plain",
      isError: true,
    });
  });

  test("url says the address of a board, of a card, or of the page", async () => {
    expect((await call("sideco_boards", { action: "url", board: "sprint" })).text).toBe(
      `${ORIGIN}/go/sprint`,
    );
    expect((await call("sideco_boards", { action: "url", card: "T1" })).text).toBe(`${ORIGIN}/go/sprint/T1`);
    expect((await call("sideco_boards", { action: "url" })).text).toBe(ORIGIN);
    expect(await call("sideco_boards", { action: "url", card: "T9", board: "sprint" })).toEqual({
      text: "no T9 on sprint",
      isError: true,
    });
  });

  test("open shows the page, not only the companion; a page already open is left alone", async () => {
    expect((await call("sideco_boards", { action: "open" })).text).toBe("opened in the browser");
    expect(shown).toEqual([ORIGIN]);
    hub.subscribe(() => {});
    expect((await call("sideco_boards", { action: "open" })).text).toBe("already open in the browser");
    expect(shown).toEqual([ORIGIN]);
  });

  test("open that cannot show the page gives the address to pass on", async () => {
    page = { origin: ORIGIN, show: async () => false };
    const refused = await call("sideco_boards", { action: "open" });
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain(ORIGIN);
  });

  test("only the actions that read are sent again when an answer is lost", () => {
    expect(["list", "show", "find", "url"].every((a) => readsOnly("sideco_boards", a))).toBe(true);
    expect(["new", "rm", "hint", "retitle", "open"].some((a) => readsOnly("sideco_boards", a))).toBe(false);
    expect(readsOnly("sideco_cards", "add")).toBe(false);
  });
});

describe("sideco_cards retypes a card, and takes back the agent's own gesture (T463)", () => {
  test("retype: the card takes another kind and the next id of its letter", async () => {
    expect((await call("sideco_cards", { action: "retype", card: "T1", type: "story" })).isError).toBe(false);
    expect(findElement(sprint(), "S1")).toMatchObject({
      type: "story",
    });
  });

  test("undo, with dry_run first: named as the command line names it; redo puts it back", async () => {
    await call("sideco_cards", { action: "add", type: "task", title: "Payer", lane: "todo" });
    expect((await call("sideco_cards", { action: "undo", board: "sprint", dry_run: true })).text).toMatch(
      /^would undo seq \d+: add task "Payer"/,
    );
    expect(findElement(sprint(), "T2")).toBeDefined();
    expect((await call("sideco_cards", { action: "undo", board: "sprint" })).text).toMatch(
      /^undid seq \d+: add task/,
    );
    expect(findElement(sprint(), "T2")).toBeUndefined();
    expect((await call("sideco_cards", { action: "redo" })).text).toMatch(/^redid seq \d+: add task/);
    expect(findElement(sprint(), "T2")).toBeDefined();
  });

  test("undo with nothing of the agent's to take back is refused in words, never the human's gesture", async () => {
    const refused = await call("sideco_cards", { action: "undo", board: "sprint" });
    expect(refused.isError).toBe(true);
    expect(findElement(sprint(), "T1")).toBeDefined();
  });
});
