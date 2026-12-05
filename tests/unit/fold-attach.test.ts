/**
 * A kanban viewed folded (T457): a card put inside a block, a story and its tasks, is attached to the
 * story; a task taken out of its block is detached, as a file put in a folder or taken out (T480, N387).
 * The move and its attachment are one gesture: one Undo takes both back.
 */
import { describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { type Command, parseCommand } from "../../src/domain/commands.ts";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { findBoard } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { toEnd } from "../../src/web/cell-ends.ts";
import { foldDrop } from "../../src/web/fold-attach.ts";
import { keyMove } from "../../src/web/view.ts";
import { T0, table } from "../support.ts";

// Folded, todo reads S1, T2, T3 (its block), then T1 and S2; T4 is S1's, in doing.
const SPRINT = `board new "Sprint" --format kanban --id sprint
add story "Payer en ligne"
add task "Relire le contrat"
add task "Brancher la banque" --from S1
add task "Écran de paiement" --from S1
add task "Mesurer" --from S1 --lane doing
add story "Livrer"
view folded`;

const sprint = (script = SPRINT) => table(script).board("sprint");
const move = (id: string, lane: string, before?: string): Command => ({
  kind: "move",
  board: "sprint",
  id,
  lane,
  ...(before ? { before } : {}),
});
const attach = (id: string, parent: string): Command => ({ kind: "attach", board: "sprint", id, parent });
const detach = (id: string): Command => ({ kind: "detach", board: "sprint", id });

describe("a card put inside a block is attached to its story (T480)", () => {
  test("between two of its tasks", () => {
    expect(foldDrop(sprint(), move("T1", "todo", "T3"))).toEqual([
      move("T1", "todo", "T3"),
      attach("T1", "S1"),
    ]);
  });

  test("between the story and its first task", () => {
    expect(foldDrop(sprint(), move("T1", "todo", "T2"))).toEqual([
      move("T1", "todo", "T2"),
      attach("T1", "S1"),
    ]);
  });

  test("Shift+↑ under the block's last task takes it in", () => {
    const command = keyMove(sprint(), "T1", "up");
    expect(command).toEqual(move("T1", "todo", "T3"));
    if (command) expect(foldDrop(sprint(), command)).toEqual([command, attach("T1", "S1")]);
  });

  test("a task of another story, from another lane, is attached to the block's", () => {
    const board = sprint(`${SPRINT}\nadd task "Préparer" --from S2 --lane doing`);
    expect(foldDrop(board, move("T5", "todo", "T3"))).toEqual([move("T5", "todo", "T3"), attach("T5", "S1")]);
  });
});

describe("a task taken out of its block is detached (T480)", () => {
  test("put after the cards that follow the block", () => {
    expect(foldDrop(sprint(), move("T3", "todo"))).toEqual([move("T3", "todo"), detach("T3")]);
  });

  test("Shift+↑ on the block's first task takes it above its story", () => {
    const board = sprint(`board new "Sprint" --format kanban --id sprint
add task "Avant"
add story "Payer en ligne"
add task "Brancher la banque" --from S1
view folded`);
    const command = keyMove(board, "T2", "up");
    expect(command).toEqual(move("T2", "todo", "S1"));
    if (command) expect(foldDrop(board, command)).toEqual([command, detach("T2")]);
  });
});

describe("what stays a move alone (T480)", () => {
  test("a card sent to the top goes above the first card shown, not inside a block the board's order starts with", () => {
    // Stored, the task comes before its story; shown, the story comes first.
    const board = sprint(`board new "Sprint" --format kanban --id sprint
add task "Brancher la banque"
add story "Payer en ligne"
add task "Libre"
attach T1 S1
view folded`);
    const top = toEnd(board, "T2", true);
    expect(top).toEqual(move("T2", "todo", "S1"));
    if (top) expect(foldDrop(board, top)).toEqual([top]);
  });

  test("a card shown last is at the foot of its lane already", () => {
    expect(toEnd(sprint(), "S2", false)).toBeUndefined();
  });

  test("a task put in another place of its own block, its last one included", () => {
    expect(foldDrop(sprint(), move("T2", "todo", "T1"))).toEqual([move("T2", "todo", "T1")]);
  });

  test("a task carried to another lane: it goes on with its story, it does not leave it", () => {
    expect(foldDrop(sprint(), move("T2", "doing"))).toEqual([move("T2", "doing")]);
  });

  test("a card put right after a block, or at the end of a lane, joins no block", () => {
    expect(foldDrop(sprint(), move("T4", "todo", "T1"))).toEqual([move("T4", "todo", "T1")]);
    expect(foldDrop(sprint(), move("T4", "todo"))).toEqual([move("T4", "todo")]);
  });

  test("a story is no task of another", () => {
    expect(foldDrop(sprint(), move("S2", "todo", "T3"))).toEqual([move("S2", "todo", "T3")]);
  });

  test("the plain view", () => {
    const plain = sprint(SPRINT.replace("\nview folded", ""));
    expect(foldDrop(plain, move("T1", "todo", "T3"))).toEqual([move("T1", "todo", "T3")]);
  });

  test("anything but a move along lanes", () => {
    const rename: Command = { kind: "rename", board: "sprint", id: "T1", label: "Autre" };
    expect(foldDrop(sprint(), rename)).toEqual([rename]);
  });
});

describe("one gesture, one undo (T480)", () => {
  test("the card dropped in a block is shown in it, and one Undo takes it back where it was, free", () => {
    const hub = new Hub(memoryJournal(), () => new Date(T0));
    hub.dispatch(parseBatch(SPRINT, undefined).map(parseCommand), { actor: "agent" });
    const board = () => findBoard(hub.workspace, "sprint");
    const shown = () => layoutBoard(board() ?? sprint()).cards.map((c) => c.id);
    const before = shown();
    const live = board();
    if (!live) throw new Error("no board");
    hub.dispatch(foldDrop(live, move("T1", "todo", "T3")), { actor: "human", together: true });
    expect(shown().slice(0, 4)).toEqual(["S1", "T2", "T1", "T3"]);
    expect(board()?.elements.find((e) => e.id === "T1")?.parent).toBe("S1");
    hub.dispatch([{ kind: "undo", board: "sprint" }], { actor: "human" });
    expect(shown()).toEqual(before);
    expect(board()?.elements.find((e) => e.id === "T1")?.parent).toBeUndefined();
  });
});
