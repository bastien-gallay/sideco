/**
 * A kanban viewed folded (T457, S451): each story with its tasks right under it, a little in from the left; the
 * plain view stays the default. A task whose story is in another lane keeps its place and its ↳ S1.
 */
import { describe, expect, test } from "bun:test";
import { describeChanges } from "../../src/domain/digest.ts";
import { fromModel, toModel } from "../../src/domain/export/model.ts";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { windowOf } from "../../src/domain/layout/lane-window.ts";
import { findBoard } from "../../src/domain/workspace.ts";
import { table } from "../support.ts";

const SPRINT = `board new "Sprint" --format kanban --id sprint
add story "Payer en ligne"
add task "Relire le contrat"
add task "Brancher la banque" --from S1
add task "Écran de paiement" --from S1
add task "Mesurer" --from S1 --lane doing`;

const cardsOf = (t: ReturnType<typeof table>) => {
  const cards = layoutBoard(t.board()).cards;
  const at = (id: string) => {
    const card = cards.find((c) => c.id === id);
    if (!card) throw new Error(`no card ${id}`);
    return card;
  };
  return { at, order: cards.map((c) => c.id) };
};

describe("the folded view (T457)", () => {
  test("plain by default: the cards in the board's order, all as wide", () => {
    const { at, order } = cardsOf(table(SPRINT));
    expect(order.slice(0, 4)).toEqual(["S1", "T1", "T2", "T3"]);
    expect(at("T2").x).toBe(at("S1").x);
    expect(at("T2").w).toBe(at("S1").w);
  });

  test("folded, the story's tasks come right under it, a little in, the story as wide as its lane", () => {
    const t = table(`${SPRINT}\nview folded`);
    const { at, order } = cardsOf(t);
    expect(order.slice(0, 4)).toEqual(["S1", "T2", "T3", "T1"]);
    const [story, first, second] = [at("S1"), at("T2"), at("T3")];
    expect(first.x).toBe(story.x + 16);
    expect(first.x + first.w).toBe(story.x + story.w);
    expect(first.y).toBe(story.y + story.h + 4);
    expect(second.y).toBe(first.y + first.h + 4);
    // A task on its own stands as any card, under the block.
    expect(at("T1").x).toBe(story.x);
    expect(at("T1").y).toBe(second.y + second.h + 10);
    // A task whose story is in another lane keeps its place, and names its story.
    expect(at("T4").x).toBeGreaterThan(story.x + story.w);
    expect(at("T4").kin).toBe("↳ S1");
  });

  test("set from the terminal, taken back by undo, told to Claude; the same view again changes nothing", () => {
    const t = table(SPRINT, "human");
    const mark = t.seq;
    t.script("view folded", "human");
    expect(t.board().view).toBe("folded");
    const seq = t.seq;
    t.script("view folded", "human");
    expect(t.seq).toBe(seq);
    expect(describeChanges(t.events, mark).text).toContain("~ board viewed folded");
    t.script("undo", "human");
    expect(t.board().view).toBeUndefined();
  });

  test("a board with no story to split refuses it", () => {
    const t = table('board new "Rétro" --format retro --id retro');
    expect(() => t.script("view folded")).toThrow("nothing to fold");
  });

  test("the model file keeps it", () => {
    const model = toModel(table(`${SPRINT}\nview folded`).board());
    expect(model.view).toBe("folded");
    const back = table("");
    for (const command of fromModel(model, "copie")) back.do(command);
    expect(findBoard(back.ws, "copie")?.view).toBe("folded");
  });
});

test("a column's window reads the gaps line by line: tasks close under their story take less room (T457)", () => {
  expect(windowOf([40, 40], 0, 84, [4])).toBeUndefined();
  expect(windowOf([40, 40], 0, 84, 10)).toBeDefined();
});
