/**
 * A folder renamed or emptied in one command (S527, T686, D81): every board it holds takes the new name, or
 * none, each board one gesture of its own, all taken back by one undo (T692); the answer says how many boards moved.
 */
import { describe, expect, test } from "bun:test";
import { boardAction, parseBatch } from "../../src/cli/argv.ts";
import { onNoBoard } from "../../src/cli/choose.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { folderSaid } from "../../src/domain/describe.ts";
import { outcomeOf } from "../../src/domain/folders.ts";
import { findBoard } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { runTool, TOOLS } from "../../src/server/mcp-tools.ts";
import { T0, table } from "../support.ts";

const SHELF = `board new "Sprint" --format kanban --id sprint
folder "Équipe"
board new "Rétro" --format retro --id retro
folder "Équipe"
board new "Carte" --format story-map --id carte
folder "Produit"
board new "Seul" --format kanban --id seul`;

const folders = (t: ReturnType<typeof table>) =>
  Object.fromEntries(t.ws.boards.map((b) => [b.id, b.folder ?? ""]));

describe("a folder renamed in one command (T686)", () => {
  test("every board of the folder takes the new name, the others stay", () => {
    const t = table(SHELF);
    t.do({ kind: "rename-folder", folder: "Équipe", to: "Squad" });
    expect(folders(t)).toEqual({ sprint: "Squad", retro: "Squad", carte: "Produit", seul: "" });
  });

  test("renamed to an empty name, the folder is emptied: its boards are in none", () => {
    const t = table(SHELF);
    t.do({ kind: "rename-folder", folder: "Équipe", to: "" });
    expect(folders(t)).toEqual({ sprint: "", retro: "", carte: "Produit", seul: "" });
  });

  test("renamed to a folder there already, the two are one", () => {
    const t = table(SHELF);
    t.do({ kind: "rename-folder", folder: "Équipe", to: "Produit" });
    expect(folders(t)).toEqual({ sprint: "Produit", retro: "Produit", carte: "Produit", seul: "" });
  });

  test("each board is a gesture of its own, one undo on any takes them all back (T692, D85)", () => {
    const t = table(SHELF);
    t.do({ kind: "rename-folder", folder: "Équipe", to: "Squad" });
    expect(t.board("retro").trails.agent?.undo.at(-1)?.name).toBe(
      t.board("sprint").trails.agent?.undo.at(-1)?.name,
    );
    t.do({ kind: "undo", board: "retro" });
    expect(folders(t)).toMatchObject({ sprint: "Équipe", retro: "Équipe" });
  });

  test("the same name asks for nothing: nothing is recorded", () => {
    const t = table(SHELF);
    const before = t.events.length;
    t.do({ kind: "rename-folder", folder: "Équipe", to: "Équipe" });
    expect(t.events.length).toBe(before);
  });

  test("a folder no board carries is refused, naming those there are", () => {
    expect(() => table(SHELF).do({ kind: "rename-folder", folder: "Equipe", to: "Squad" })).toThrow(
      'no folder "Equipe" (folders: Équipe, Produit)',
    );
  });

  test("the answer says how many boards moved, and which", () => {
    const t = table(SHELF);
    expect(folderSaid(t.ws, { kind: "rename-folder", folder: "Équipe", to: "Squad" })).toBe(
      'folder "Équipe" renamed "Squad": 2 boards (sprint, retro)',
    );
    expect(folderSaid(t.ws, { kind: "rename-folder", folder: "Équipe", to: "Équipe" })).toBe(
      'folder "Équipe" has that name already: no board moved',
    );
    expect(folderSaid(t.ws, { kind: "rename-folder", folder: "Produit", to: "" })).toBe(
      'folder "Produit" emptied: 1 board (carte)',
    );
  });
});

describe("the command line and the MCP say it alike (T686)", () => {
  test('`folder "Old" --rename "New"` is the rename, on no board; `--rename ""` empties', () => {
    expect(boardAction(["folder", "Équipe", "--rename", "Squad"], "sprint").command).toEqual({
      kind: "rename-folder",
      folder: "Équipe",
      to: "Squad",
    });
    expect(parseBatch('folder "Équipe" --rename ""', "sprint").map(parseCommand)).toEqual([
      { kind: "rename-folder", folder: "Équipe", to: "" },
    ]);
  });

  test("a rename takes no default board: with several boards and none named, it is not asked which", () => {
    expect(onNoBoard("folder", ["Équipe", "--rename", "Squad"])).toBe(true);
    expect(onNoBoard("folder", ["Équipe"])).toBe(false);
    expect(onNoBoard("colour", ["prio", "blue"])).toBe(true);
  });

  test("sideco_boards' folder with rename and a board is refused: the rename is the folder's", async () => {
    const hub = new Hub(memoryJournal(), () => new Date(T0));
    hub.dispatch(parseBatch(SHELF, undefined).map(parseCommand), { actor: "human" });
    const tool = TOOLS.find((t) => t.name === "sideco_boards");
    if (!tool) throw new Error("no sideco_boards");
    const said = await runTool(
      tool,
      { hub, session: "agent-1" },
      { action: "folder", board: "sprint", folder: "Équipe", rename: "Squad" },
    );
    expect(said).toEqual({
      text: "folder with rename renames the folder, every board of it: give no board",
      isError: true,
    });
    expect(findBoard(hub.workspace, "retro")?.folder).toBe("Équipe");
  });

  test("sideco_boards' folder with rename renames the folder and says how many boards moved", async () => {
    const hub = new Hub(memoryJournal(), () => new Date(T0));
    hub.dispatch(parseBatch(SHELF, undefined).map(parseCommand), { actor: "human" });
    const tool = TOOLS.find((t) => t.name === "sideco_boards");
    if (!tool) throw new Error("no sideco_boards");
    const said = await runTool(
      tool,
      { hub, session: "agent-1" },
      { action: "folder", folder: "Équipe", rename: "Squad" },
    );
    expect(said.isError).toBe(false);
    expect(said.text).toContain('folder "Équipe" renamed "Squad": 2 boards (sprint, retro)');
    expect(findBoard(hub.workspace, "retro")?.folder).toBe("Squad");
  });
});

describe("what a new name does, said by the home page before it is sent (T699)", () => {
  const folders = ["Équipe", "Produit"];
  test("the same name does nothing; empty, it empties; a folder there already, it joins; else a plain renaming", () => {
    expect(outcomeOf(folders, "Équipe", "Équipe")).toBe("same");
    expect(outcomeOf(folders, "Équipe", "")).toBe("empties");
    expect(outcomeOf(folders, "Équipe", "Produit")).toBe("joins");
    expect(outcomeOf(folders, "Équipe", "Squad")).toBe("plain");
  });
});
