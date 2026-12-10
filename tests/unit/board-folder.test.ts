/**
 * A board made in a folder (S527, T687, D81): `board new … --folder "Name"`, and the MCP's new with a folder.
 * Made of another board's cards, or to detail one of its cards, a board takes that board's folder when it is
 * given none, as an archive does: in the gesture that makes it, so that one undo takes it all back.
 */
import { describe, expect, test } from "bun:test";
import { boardAction, parseBatch } from "../../src/cli/argv.ts";
import { boardFrom } from "../../src/domain/board-from.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { describeChanges } from "../../src/domain/digest.ts";
import { fromModel, toModel } from "../../src/domain/export/model.ts";
import { findBoard } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { runTool, TOOLS } from "../../src/server/mcp-tools.ts";
import { describeEvent } from "../../src/web/event-words.ts";
import { T0, table } from "../support.ts";

const FILED = `board new "Parcours" --format story-map --id parcours
folder "Produit"
add activity "Commander" --col 1
board new "Sprint" --format kanban --id sprint
folder "Équipe"
add task "Brancher la banque" --lane todo
add task "Envoyer le reçu" --lane todo`;

const folderOf = (t: ReturnType<typeof table>, id: string) => findBoard(t.ws, id)?.folder;

describe("a board made in a folder (T687)", () => {
  test("board new --folder files the new board there", () => {
    const t = table(`${FILED}\nboard new "Retro" --format retro --id retro --folder "Équipe"`);
    expect(folderOf(t, "retro")).toBe("Équipe");
  });

  test("made with no folder, a board is in none", () => {
    const t = table(`${FILED}\nboard new "Libre" --format kanban --id libre`);
    expect(folderOf(t, "libre")).toBeUndefined();
  });

  test("made to detail a card, it takes the folder of that card's board", () => {
    const t = table(`${FILED}\nboard new "Commander en détail" --format flow --id detail --on A1`);
    expect(folderOf(t, "detail")).toBe("Produit");
  });

  test("a folder given wins over the one it would take", () => {
    const t = table(`${FILED}\nboard new "Ailleurs" --format flow --id ailleurs --on A1 --folder "Équipe"`);
    expect(folderOf(t, "ailleurs")).toBe("Équipe");
  });

  test("made of another board's cards, it takes that board's folder", () => {
    const t = table(FILED);
    const sprint = findBoard(t.ws, "sprint");
    if (!sprint) throw new Error("no sprint");
    const made = boardFrom(t.ws, sprint, ["T1"], "Banque");
    for (const command of made.commands) t.do(command as unknown as Record<string, unknown>);
    expect(folderOf(t, made.board)).toBe("Équipe");
  });

  test("the folder is part of the making, no gesture of its own: nothing to take back on the new board", () => {
    const t = table(`${FILED}\nboard new "Commander en détail" --format flow --id detail --on A1`);
    expect(t.events.at(-1)).toMatchObject({ event: "BoardCreated", board: "detail", folder: "Produit" });
    expect(findBoard(t.ws, "detail")?.trails).toEqual({});
  });

  test("made of another board's cards, one undo still takes the new board away, its folder with it", () => {
    // Sent as the hub sends them, together: one gesture (mcp-board-from.ts).
    const hub = new Hub(memoryJournal(), () => new Date(T0));
    hub.dispatch(parseBatch(FILED, undefined).map(parseCommand), { actor: "human" });
    const sprint = findBoard(hub.workspace, "sprint");
    if (!sprint) throw new Error("no sprint");
    const made = boardFrom(hub.workspace, sprint, ["T1"], "Banque");
    hub.dispatch(made.commands, { actor: "agent", session: "agent-1", together: true });
    expect(findBoard(hub.workspace, made.board)?.folder).toBe("Équipe");
    hub.dispatch([{ kind: "undo", board: made.board }], { actor: "agent", session: "agent-1" });
    expect(findBoard(hub.workspace, made.board)).toBeUndefined();
    expect(findBoard(hub.workspace, "sprint")?.elements.map((e) => e.id)).toContain("T1");
  });

  test("the page says the folder a board is made in", () => {
    const t = table(`${FILED}\nboard new "Retro" --format retro --id retro --folder "Équipe"`);
    expect(describeEvent(t.events.at(-1) as never, "fr")).toBe(
      "Claude crée le tableau « Retro » dans « Équipe »",
    );
    expect(describeEvent(t.events.at(-1) as never, "en")).toBe(
      "Claude creates the board “Retro” in “Équipe”",
    );
  });

  test("the command line says it: --folder on board new", () => {
    expect(
      boardAction(["board", "new", "Retro", "--format", "retro", "--folder", "Équipe"], undefined).command,
    ).toEqual({
      kind: "create-board",
      board: "retro",
      title: "Retro",
      format: "retro",
      folder: "Équipe",
    });
  });

  test("the MCP's new takes a folder", async () => {
    const hub = new Hub(memoryJournal(), () => new Date(T0));
    const tool = TOOLS.find((t) => t.name === "sideco_boards");
    if (!tool) throw new Error("no sideco_boards");
    const said = await runTool(
      tool,
      { hub, session: "agent-1" },
      { action: "new", title: "Rétro", format: "retro", folder: "Équipe" },
    );
    expect(said.isError).toBe(false);
    expect(findBoard(hub.workspace, "retro")?.folder).toBe("Équipe");
  });

  test("a folder given empty is none: it takes not its source's", () => {
    const t = table(`${FILED}\nboard new "Hors dossier" --format flow --id hors --on A1 --folder ""`);
    expect(folderOf(t, "hors")).toBeUndefined();
    expect(
      parseCommand({ kind: "create-board", board: "b", title: "B", format: "kanban", folder: "  " }),
    ).toMatchObject({ folder: "" });
  });

  test("a model made again keeps its own folder, none included: never its card's board's", () => {
    const t = table(`${FILED}\nboard new "Détail" --format flow --id detail --on A1 --folder ""`);
    const detail = findBoard(t.ws, "detail");
    if (!detail) throw new Error("no detail");
    const model = toModel(detail, "Commander");
    t.do({ kind: "remove-board", board: "detail" });
    for (const command of fromModel(model, "detail-2", t.ws))
      t.do(command as unknown as Record<string, unknown>);
    expect(findBoard(t.ws, "detail-2")?.origin).toBe("A1");
    expect(folderOf(t, "detail-2")).toBeUndefined();
  });

  test("a board grown from a context is filed with it: --folder is refused there", () => {
    expect(() => boardAction(["board", "new", "C", "--from", "ctx", "--folder", "X"], undefined)).toThrow(
      "not with --folder",
    );
  });

  test("the agent is told the folder a board is made in", () => {
    const t = table(FILED, "human");
    const mark = t.seq;
    t.script('board new "Retro" --format retro --id retro --folder "Équipe"', "human");
    expect(describeChanges(t.events, mark).text).toContain('+ board created: "Retro" (retro) in "Équipe"');
  });
});
