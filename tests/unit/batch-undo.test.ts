/**
 * Boards chosen on the home page and filed in one folder at once (S533, D89 D5, T709): one command, each board
 * its own gesture marked as one filing, as a folder's renaming is (T692): one undo on any of them takes it all
 * back. The shell and Claude say the same: `folder "Name" --board A,B,C`, and folder with boards.
 */
import { describe, expect, test } from "bun:test";
import { boardAction, parseBatch, tokenize, UsageError } from "../../src/cli/argv.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { findBoard, replay } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { runTool, TOOLS } from "../../src/server/mcp-tools.ts";
import { T0 } from "../support.ts";

const SHELF = `board new "Sprint" --format kanban --id sprint
board new "Rétro" --format retro --id retro
board new "Revue" --format kanban --id revue
folder "Équipe"
board new "Seul" --format kanban --id seul`;

const human = { actor: "human" as const };

function shelf(journal = memoryJournal()): Hub {
  const hub = new Hub(journal, () => new Date(T0));
  hub.dispatch(parseBatch(SHELF, undefined).map(parseCommand), human);
  return hub;
}

const folders = (hub: Hub, ...ids: string[]) => ids.map((id) => findBoard(hub.workspace, id)?.folder ?? "");
const filing = (folder: string, ...boards: string[]) => parseCommand({ kind: "file-boards", boards, folder });

describe("boards chosen filed at once, one undo (S533)", () => {
  for (const on of ["sprint", "retro", "revue"])
    test(`undone on ${on}: every board back where it was`, () => {
      const hub = shelf();
      hub.dispatch([filing("Archive", "sprint", "retro", "revue")], human);
      expect(folders(hub, "sprint", "retro", "revue")).toEqual(["Archive", "Archive", "Archive"]);
      hub.dispatch([{ kind: "undo", board: on }], human);
      expect(folders(hub, "sprint", "retro", "revue", "seul")).toEqual(["", "", "Équipe", ""]);
    });

  test("a board in that folder already is left as it is, and out of the undo", () => {
    const hub = shelf();
    hub.dispatch([filing("Équipe", "sprint", "revue")], human);
    expect(folders(hub, "sprint", "revue")).toEqual(["Équipe", "Équipe"]);
    hub.dispatch([{ kind: "undo", board: "sprint" }], human);
    expect(folders(hub, "sprint", "revue")).toEqual(["", "Équipe"]);
  });

  test("a board of them removed since: the undo is refused, naming it", () => {
    const hub = shelf();
    hub.dispatch([filing("Archive", "sprint", "retro")], human);
    hub.dispatch([{ kind: "remove-board", board: "retro" }], human);
    expect(() => hub.dispatch([{ kind: "undo", board: "sprint" }], human)).toThrow(/retro/);
    expect(folders(hub, "sprint")).toEqual(["Archive"]);
  });

  test("a board unknown refuses it all, naming it", () => {
    const hub = shelf();
    expect(() => hub.dispatch([filing("Archive", "sprint", "nulle-part")], human)).toThrow(/nulle-part/);
    expect(folders(hub, "sprint")).toEqual([""]);
  });

  test("the journal replays it as it was played, the undo included", () => {
    const journal = memoryJournal();
    const hub = shelf(journal);
    hub.dispatch([filing("Archive", "sprint", "retro")], human);
    hub.dispatch([{ kind: "undo", board: "retro" }], human);
    const again = replay(journal.load());
    expect(["sprint", "retro"].map((id) => findBoard(again, id)?.folder ?? "")).toEqual(
      folders(hub, "sprint", "retro"),
    );
  });
});

describe("the same from the shell and from Claude (S533, D6)", () => {
  test('`folder "Name" --board A,B` sends one filing of both; one board, a folder as before', () => {
    expect(boardAction(tokenize('folder "Archive" --board sprint,retro'), undefined).command).toEqual({
      kind: "file-boards",
      boards: ["sprint", "retro"],
      folder: "Archive",
    });
    expect(boardAction(tokenize('folder "Archive" --board sprint'), undefined).command).toEqual({
      kind: "folder",
      board: "sprint",
      folder: "Archive",
    });
    expect(() => boardAction(tokenize('folder "Archive" --board sprint,,retro'), undefined)).toThrow(
      UsageError,
    );
  });

  test("sideco_boards' folder with boards files them at once; one undo takes them back", async () => {
    const hub = shelf();
    const tool = TOOLS.find((t) => t.name === "sideco_boards");
    if (!tool) throw new Error("no sideco_boards");
    const context = { hub, session: "agent-1" };
    const said = await runTool(tool, context, {
      action: "folder",
      boards: ["sprint", "retro"],
      folder: "Archive",
    });
    expect(said.isError).toBe(false);
    expect(folders(hub, "sprint", "retro")).toEqual(["Archive", "Archive"]);
    hub.dispatch([{ kind: "undo", board: "retro" }], { actor: "agent", session: "agent-1" });
    expect(folders(hub, "sprint", "retro")).toEqual(["", ""]);
    // board and boards both: refused, nothing filed.
    const both = await runTool(tool, context, {
      action: "folder",
      board: "seul",
      boards: ["sprint"],
      folder: "X",
    });
    expect(both).toEqual({ text: "folder takes board or boards, not both", isError: true });
  });
});
