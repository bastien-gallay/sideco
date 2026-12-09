/**
 * A story map's step of the journey is a `step` under the letter J: a kanban's
 * task is a piece of work, and the two no longer share a name nor a letter, so a
 * task does not cross to a story map (S472). A
 * journal written before keeps its `task` cards: they are read as steps.
 */
import { expect, test } from "bun:test";
import { findFormat, findType } from "../../src/domain/formats.ts";
import { renumbering } from "../../src/domain/letters.ts";
import { apply, findElement } from "../../src/domain/workspace.ts";
import { T0, table } from "../support.ts";

const MAP = `board new "Carte" --format story-map --id carte`;

test("a story map's step is minted under J, and keeps the name and letter it had", () => {
  const step = findFormat("story-map")?.types.find((t) => t.id === "step");
  expect(step?.prefix).toBe("J");
  expect(step?.formerIds).toEqual(["task"]);
  expect(step?.formerPrefixes).toEqual(["T"]);
  expect(findFormat("story-map")?.backbone).toEqual(["activity", "step"]);
});

test("`add step` makes a J card; the former name still makes one", () => {
  const t = table(`${MAP}\nadd step "Choisir" --col 1\nadd task "Payer" --col 2`);
  expect(t.board().elements.map((e) => [e.id, e.type])).toEqual([
    ["J1", "step"],
    ["J2", "step"],
  ]);
});

test("a task an older journal left on a story map is read as a step, and renumber gives it a J", () => {
  const t = table(MAP);
  const format = findFormat("story-map");
  if (!format) throw new Error("no story map");
  expect(findType(format, "task")?.id).toBe("step");
  apply(t.ws, {
    seq: t.ws.seq + 1,
    ts: T0,
    actor: "agent",
    event: "ElementAdded",
    board: "carte",
    id: "T7",
    type: "task",
    label: "Choisir",
    col: 1,
    lane: "",
  });
  expect(findElement(t.board(), "T7")?.type).toBe("step");
  expect(renumbering(t.ws)).toEqual([{ board: "carte", id: "T7", to: "J1", why: "letter" }]);
});

test("a kanban's task is not a step: a story map refuses it, its letter T has no kind there (S472, D51)", () => {
  const t = table(`board new "Sprint" --format kanban --id sprint\nadd task "Brancher" --lane todo\n${MAP}`);
  expect(() => t.script("move T1 --to-board carte", "agent", "sprint")).toThrow(
    'Story Mapping has no "task (T)" (types: activity (A), step (J), story (S)): T1 cannot go there; sideco retype T1 story first',
  );
  t.script("retype T1 story", "agent", "sprint");
  t.script("move S1 --to-board carte", "agent", "sprint");
  expect(findElement(t.board("carte"), "S1")?.type).toBe("story");
});
