/**
 * A kanban viewed folded (T457): a card put inside a block, a story and its tasks, is attached to the
 * story; a task taken out of its block is detached, as a file put in a folder or taken out (T480, N387).
 * The move and its attachment are one gesture: one Undo takes both back.
 */
import { describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { type Command, parseCommand } from "../../src/domain/commands.ts";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { type Board, findBoard } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { toEnd } from "../../src/web/cell-ends.ts";
import { foldDrop, foldDrops, inPlace, outAtFoot } from "../../src/web/fold-attach.ts";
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
/** What Shift and ↓ ask for on a folded kanban, as card-drop.ts's keyCommand puts it together. */
const shiftDown = (board: Board, id: string) => keyMove(board, id, "down") ?? outAtFoot(board, id);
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
    expect(foldDrop(sprint(), move("T3", "todo", "S2"))).toEqual([move("T3", "todo", "S2"), detach("T3")]);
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

describe("a story with no task yet receives its first one (T481)", () => {
  test("a task of a block sent right under such a story leaves its block, and enters no other (T483)", () => {
    expect(foldDrop(sprint(), move("T3", "todo"))).toEqual([move("T3", "todo"), detach("T3")]);
  });

  test("a story whose tasks are all in another lane is no empty one", () => {
    const board = sprint(`board new "Sprint" --format kanban --id sprint
add task "Libre"
add story "Livrer"
add task "Ailleurs" --from S1 --lane doing
view folded`);
    expect(foldDrop(board, move("T1", "todo"))).toEqual([move("T1", "todo")]);
  });

  test("a card put right under it, the lane's last story, becomes its task", () => {
    expect(foldDrop(sprint(), move("T1", "todo"))).toEqual([move("T1", "todo"), attach("T1", "S2")]);
  });

  test("Shift+↓ from right above it takes the card in", () => {
    const board = sprint(`board new "Sprint" --format kanban --id sprint
add task "Libre"
add story "Livrer"
add task "Après"
view folded`);
    const command = keyMove(board, "T1", "down");
    expect(command).toEqual(move("T1", "todo", "T2"));
    if (command) expect(foldDrop(board, command)).toEqual([command, attach("T1", "S1")]);
  });
});

describe("a card crossing an empty story with Shift and an arrow (T483)", () => {
  // In todo, T1 is S1's, whose block is in doing: it shows free, above S2, a story with no task.
  const CROSS = `board new "Sprint" --format kanban --id sprint
add story "Payer en ligne" --lane doing
add task "Brancher la banque" --from S1
add story "Livrer"
add task "Après"
view folded`;

  test("a card that is a story's keeps it as it goes by", () => {
    const board = sprint(CROSS);
    const command = shiftDown(board, "T1");
    expect(command).toEqual(move("T1", "todo", "T2"));
    if (command) expect(foldDrop(board, command)).toEqual([command]);
  });

  test("a free card goes in", () => {
    const board = sprint(`${CROSS}\ndetach T1`);
    const down = shiftDown(board, "T1");
    expect(down).toEqual(move("T1", "todo", "T2"));
    if (down) expect(foldDrop(board, down)).toEqual([down, attach("T1", "S2")]);
  });
});

describe("Shift+↓ on the last task of a lane's last block takes it out at the foot (T481)", () => {
  const LAST = `board new "Sprint" --format kanban --id sprint
add task "Libre"
add story "Payer en ligne"
add task "Brancher la banque" --from S1
add task "Écran de paiement" --from S1
view folded`;

  test("it goes to the foot of the lane, no longer the story's", () => {
    const board = sprint(LAST);
    const command = shiftDown(board, "T3");
    expect(command).toEqual(move("T3", "todo"));
    if (command) expect(foldDrop(board, command)).toEqual([command, detach("T3")]);
  });

  test("a free card last in its lane has nowhere lower to go", () => {
    const board = sprint(`${LAST}\nadd task "En bas"`);
    expect(shiftDown(board, "T4")).toBeUndefined();
  });
});

describe("cards chosen and carried together into a block (T481)", () => {
  test("are each the story's, in one gesture", () => {
    const board = sprint(`${SPRINT}\nadd task "Préparer" --lane doing`);
    const carried = [move("T4", "todo", "T3"), move("T5", "todo", "T3")];
    expect(foldDrops(board, carried)).toEqual([
      move("T4", "todo", "T3"),
      move("T5", "todo", "T3"),
      attach("T5", "S1"),
    ]);
  });
});

describe("what stays a move alone (T480)", () => {
  test("a task carried to the foot of another lane, the lane ending with an empty story (T481)", () => {
    const board = sprint(`${SPRINT}\nadd story "Plus tard" --lane doing`);
    expect(foldDrop(board, move("T2", "doing"))).toEqual([move("T2", "doing")]);
  });

  test("the block's last task, at the foot of its lane, let go where it is (T481)", () => {
    const board = sprint(`board new "Sprint" --format kanban --id sprint
add story "Payer en ligne"
add task "Brancher la banque" --from S1
view folded`);
    expect(inPlace(board, move("T1", "todo"))).toBe(true);
    expect(inPlace(board, move("T1", "todo", "S1"))).toBe(false);
  });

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

  test("a card put right after a block joins no block", () => {
    expect(foldDrop(sprint(), move("T4", "todo", "T1"))).toEqual([move("T4", "todo", "T1")]);
  });

  test("nor does one put at the end of a lane that ends with a free card", () => {
    expect(foldDrop(sprint(), move("T4", "doing"))).toEqual([move("T4", "doing")]);
  });

  test("a task of the block put lower in it, its story's last task shown, stays the story's", () => {
    const board = sprint(`board new "Sprint" --format kanban --id sprint
add story "Payer en ligne"
add task "Brancher la banque" --from S1
add task "Écran de paiement" --from S1
view folded`);
    expect(shiftDown(board, "T1")).toEqual(move("T1", "todo"));
    expect(foldDrop(board, move("T1", "todo"))).toEqual([move("T1", "todo")]);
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

  test("cards carried together into a block: one Undo takes all of them back, free (T481)", () => {
    const hub = new Hub(memoryJournal(), () => new Date(T0));
    const script = `${SPRINT}\nadd task "Préparer" --lane doing\nadd task "Tester" --lane doing`;
    hub.dispatch(parseBatch(script, undefined).map(parseCommand), { actor: "agent" });
    const board = () => findBoard(hub.workspace, "sprint");
    const parents = () => ["T5", "T6"].map((id) => board()?.elements.find((e) => e.id === id)?.parent);
    const live = board();
    if (!live) throw new Error("no board");
    const carried = foldDrops(live, [move("T5", "todo", "T3"), move("T6", "todo", "T3")]);
    hub.dispatch(carried, { actor: "human", together: true });
    expect(parents()).toEqual(["S1", "S1"]);
    hub.dispatch([{ kind: "undo", board: "sprint" }], { actor: "human" });
    expect(parents()).toEqual([undefined, undefined]);
    expect(["T5", "T6"].map((id) => board()?.elements.find((e) => e.id === id)?.lane)).toEqual([
      "doing",
      "doing",
    ]);
  });
});
