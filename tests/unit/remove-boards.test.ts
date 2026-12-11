/**
 * Boards chosen on the home page and removed at once (S533, D89b, T710): one command, each board its own
 * gesture marked as one removal, as boards filed at once are (T709): one undo on any of them brings them all
 * back, their cards with them. A board of a filing removed since by another gesture still refuses that filing's
 * undo, by its name: a board the gesture removed itself is its own, not removed since.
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
add task "Relire" --lane todo
board new "Rétro" --format retro --id retro
board new "Seul" --format kanban --id seul`;

const human = { actor: "human" as const };
const agent = { actor: "agent" as const, session: "agent-1" };

function shelf(journal = memoryJournal()): Hub {
  const hub = new Hub(journal, () => new Date(T0));
  hub.dispatch(parseBatch(SHELF, undefined).map(parseCommand), human);
  return hub;
}

const live = (hub: Hub) => hub.workspace.boards.map((b) => b.id).sort();
const removing = (...boards: string[]) => parseCommand({ kind: "remove-boards", boards });

describe("boards chosen removed at once, one undo (S533)", () => {
  for (const on of ["sprint", "retro"])
    test(`undone on ${on}, a board removed: every board back, its cards with it`, () => {
      const hub = shelf();
      hub.dispatch([removing("sprint", "retro")], human);
      expect(live(hub)).toEqual(["seul"]);
      hub.dispatch([{ kind: "undo", board: on }], human);
      expect(live(hub)).toEqual(["retro", "seul", "sprint"]);
      expect(findBoard(hub.workspace, "sprint")?.elements.map((e) => e.label)).toEqual(["Relire"]);
    });

  test("redone on one: both go again", () => {
    const hub = shelf();
    hub.dispatch([removing("sprint", "retro")], human);
    hub.dispatch([{ kind: "undo", board: "sprint" }], human);
    hub.dispatch([{ kind: "redo", board: "retro" }], human);
    expect(live(hub)).toEqual(["seul"]);
  });

  test("a board unknown, or removed already, refuses it all, naming it", () => {
    const hub = shelf();
    expect(() => hub.dispatch([removing("sprint", "nulle-part")], human)).toThrow(/nulle-part/);
    expect(live(hub)).toEqual(["retro", "seul", "sprint"]);
  });

  test("the journal replays it as it was played, the undo included", () => {
    const journal = memoryJournal();
    const hub = shelf(journal);
    hub.dispatch([removing("sprint", "retro")], human);
    hub.dispatch([{ kind: "undo", board: "retro" }], human);
    expect(
      replay(journal.load())
        .boards.map((b) => b.id)
        .sort(),
    ).toEqual(live(hub));
  });
});

describe("a filing's board removed since, by the other author (T709 review)", () => {
  test("its undo is refused by the board's name, not as nothing to undo", () => {
    const hub = shelf();
    hub.dispatch(
      [parseCommand({ kind: "file-boards", boards: ["sprint", "retro"], folder: "Archive" })],
      human,
    );
    hub.dispatch([{ kind: "remove-board", board: "retro" }], agent);
    expect(() => hub.dispatch([{ kind: "undo", board: "sprint" }], human)).toThrow(/"retro".*removed since/);
    expect(findBoard(hub.workspace, "sprint")?.folder).toBe("Archive");
  });
});

describe("the same from the shell and from Claude (S533, D6)", () => {
  test("`board rm A B` sends one removal of both; one board, as before", () => {
    expect(boardAction(tokenize("board rm sprint retro"), undefined).command).toEqual({
      kind: "remove-boards",
      boards: ["sprint", "retro"],
    });
    expect(boardAction(tokenize("board rm sprint"), undefined).command).toEqual({
      kind: "remove-board",
      board: "sprint",
    });
    expect(() => boardAction(tokenize("board rm"), undefined)).toThrow(UsageError);
  });

  test("sideco_boards' rm with boards removes them at once; one undo brings them back", async () => {
    const hub = shelf();
    const tool = TOOLS.find((t) => t.name === "sideco_boards");
    if (!tool) throw new Error("no sideco_boards");
    const context = { hub, session: "agent-1" };
    const said = await runTool(tool, context, { action: "rm", boards: ["sprint", "retro"] });
    expect(said).toEqual({ text: "removed boards sprint, retro", isError: false });
    hub.dispatch([{ kind: "undo", board: "retro" }], agent);
    expect(live(hub)).toEqual(["retro", "seul", "sprint"]);
    const both = await runTool(tool, context, { action: "rm", board: "seul", boards: ["sprint"] });
    expect(both).toEqual({ text: "rm takes board or boards, not both", isError: true });
  });
});
