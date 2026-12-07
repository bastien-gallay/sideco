/**
 * Archiving a board's done cards in one gesture (T442, S161): which go, and
 * which stay because a link ties them to a card still open on the board.
 */
import { describe, expect, test } from "bun:test";
import { archive } from "../../src/cli/archive.ts";
import { parseBatch } from "../../src/cli/argv.ts";
import { archiving } from "../../src/domain/archive.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { findBoard } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { T0, table } from "../support.ts";

const SPRINT = `board new "Archive" --format kanban --id archive
board new "Sprint" --format kanban --id sprint
add story "Paiement" --alias s
add task "Écrire le PRD" --lane done --alias prd
add task "Relire le PRD" --lane done --alias relire
add task "Payer par carte" --from @s --lane done
add task "Brancher les hooks" --lane doing --alias hooks
add task "Port ouvert" --lane done --alias port
link @prd @relire
link @port @hooks
detail @prd "Voir #S1, encore ouverte."
`;

const sprint = () => {
  const t = table(SPRINT);
  const board = findBoard(t.ws, "sprint");
  if (!board) throw new Error("no sprint");
  return board;
};

describe("which done cards an archive takes (T442)", () => {
  test("the done cards go, but one a link ties to a card still open: a story's task, a card linked", () => {
    expect(archiving(sprint())).toEqual({
      take: ["T1", "T2"],
      stay: [
        { id: "T3", open: ["S1"] },
        { id: "T5", open: ["T4"] },
      ],
    });
  });

  test("a card cited by #ID in a detail ties nothing", () => {
    expect(archiving(sprint()).take).toContain("T1");
  });

  test("a link between two done cards ties neither: they go together", () => {
    expect(archiving(sprint()).take).toEqual(["T1", "T2"]);
  });

  test("a board with nothing done takes nothing", () => {
    const t = table(`board new "Vide" --format kanban --id vide\nadd task "Plus tard"`);
    const board = findBoard(t.ws, "vide");
    expect(board && archiving(board)).toEqual({ take: [], stay: [] });
  });
});

describe("sideco archive (T442)", () => {
  const send = (t: ReturnType<typeof table>) => async (commands: Record<string, unknown>[]) => {
    for (const command of commands) t.do(command, "agent");
    return { seq: t.ws.seq };
  };
  const ids = (t: ReturnType<typeof table>, board: string) =>
    findBoard(t.ws, board)?.elements.map((e) => e.id);

  test("moves the done cards in one gesture, names those that stay and why; one undo brings all back", async () => {
    const t = table(SPRINT);
    const said = await archive(t.ws, "sprint", "archive", false, send(t));
    expect(said.split("\n")).toEqual([
      `archived 2 cards to archive (seq ${t.ws.seq}): T1 T2`,
      "  T3 stays: linked to S1, still open",
      "  T5 stays: linked to T4, still open",
    ]);
    expect(ids(t, "archive")).toEqual(["T1", "T2"]);
    expect(findBoard(t.ws, "archive")?.edges.map((e) => [e.src, e.dst])).toEqual([["T1", "T2"]]);
    t.script("undo", "agent", "sprint");
    expect(ids(t, "archive")).toEqual([]);
    expect(ids(t, "sprint")).toEqual(["S1", "T1", "T2", "T3", "T4", "T5"]);
  });

  test("an archive with no folder goes in its source's; one with its own keeps it (T520)", async () => {
    const t = table(SPRINT);
    t.script('folder "Équipe"', "agent", "sprint");
    await archive(t.ws, "sprint", "archive", false, send(t));
    expect(findBoard(t.ws, "archive")?.folder).toBe("Équipe");
    const other = table(SPRINT);
    other.script('folder "Équipe"', "agent", "sprint").script('folder "Vieux"', "agent", "archive");
    await archive(other.ws, "sprint", "archive", false, send(other));
    expect(findBoard(other.ws, "archive")?.folder).toBe("Vieux");
  });

  const archived = () => {
    const hub = new Hub(memoryJournal(), () => new Date(T0));
    hub.dispatch(parseBatch(`${SPRINT}folder "Équipe" --board sprint`, undefined).map(parseCommand), {
      actor: "agent",
    });
    const source = findBoard(hub.workspace, "sprint");
    if (!source) throw new Error("no board");
    const take = archiving(source).take;
    hub.dispatch([{ kind: "transfer", board: "sprint", ids: take, to: "archive", file: true }], {
      actor: "agent",
    });
    return hub;
  };

  test("one gesture: one undo on either board takes back the cards and the folder (T520)", () => {
    for (const from of ["sprint", "archive"]) {
      const hub = archived();
      expect(findBoard(hub.workspace, "archive")?.folder).toBe("Équipe");
      expect(findBoard(hub.workspace, "archive")?.trails.agent?.undo.at(-1)?.name).toBe("restore T1");
      hub.dispatch([{ kind: "undo", board: from }], { actor: "agent" });
      expect(findBoard(hub.workspace, "archive")?.elements).toEqual([]);
      expect(findBoard(hub.workspace, "archive")?.folder).toBeUndefined();
    }
  });

  test("the archive filed again by someone else: the undo still takes the cards back, and leaves the folder (T520)", () => {
    for (const from of ["sprint", "archive"]) {
      const hub = archived();
      hub.dispatch([{ kind: "folder", board: "archive", folder: "Autre" }], { actor: "human" });
      hub.dispatch([{ kind: "undo", board: from }], { actor: "agent" });
      expect(findBoard(hub.workspace, "archive")?.elements).toEqual([]);
      expect(findBoard(hub.workspace, "archive")?.folder).toBe("Autre");
    }
  });

  test("--dry-run says the same and moves nothing", async () => {
    const t = table(SPRINT);
    const said = await archive(t.ws, "sprint", "archive", true, send(t));
    expect(said.split("\n")[0]).toBe("would archive 2 cards to archive: T1 T2");
    expect(ids(t, "archive")).toEqual([]);
  });

  test("needs --to, and an archive that is there", async () => {
    const t = table(SPRINT);
    await expect(archive(t.ws, "sprint", undefined, false, send(t))).rejects.toThrow("--to ARCHIVE");
    await expect(archive(t.ws, "sprint", "nulle", false, send(t))).rejects.toThrow("nulle");
  });
});
