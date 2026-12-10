/**
 * The coffee shop, the project followed from one workshop to the next (T602, S473) and the seed of the public demo
 * (T604, N664): a batch that replays on an empty space. Each step to the next board shows a gesture of Sideco; these
 * tests keep each one there.
 */
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Board } from "../../src/domain/model.ts";
import { framesOf } from "../../src/domain/parent.ts";
import { DEMO_LIMITS } from "../../src/server/demo.ts";
import { table } from "../support.ts";

const SEED = readFileSync(join(import.meta.dir, "..", "..", "demo", "seed.sideco"), "utf8");
const { boards } = table(SEED).ws;

function board(id: string): Board {
  const found = boards.find((b) => b.id === id);
  if (!found) throw new Error(`no board ${id}`);
  return found;
}

const names = (b: Board, type: string) =>
  b.elements
    .filter((e) => e.type === type)
    .map((e) => e.label)
    .sort();

test("the coffee shop replays on an empty space, one board a step, in the project's order", () => {
  expect(boards.map((b) => b.format)).toEqual([
    "event-storming",
    "c4-context",
    "c4-container",
    "flow",
    "story-map",
    "kanban",
    "retro",
    "impact-effort",
    "class-diagram",
  ]);
});

test("every board holds an open note that says what to try", () => {
  for (const b of boards) expect(b.notes.some((n) => !n.thread && !n.resolved)).toBe(true);
});

test("the context's customer and payment service are copies of the event storming's, under their kinds there", () => {
  const events = board("coffee-events");
  const context = board("coffee-context");
  expect(names(context, "person")).toEqual(expect.arrayContaining(names(events, "actor")));
  expect(names(context, "external")).toEqual(names(events, "system"));
});

test("the containers' board details the context's system and frames its containers in it", () => {
  const containers = board("coffee-containers");
  const system = board("coffee-context").elements.find((e) => e.type === "system");
  expect(containers.origin).toBe(system?.id);
  const [frame, cards] = [...framesOf(containers)][0] ?? [];
  expect(frame?.type).toBe("system");
  expect(cards?.map((c) => c.type).sort()).toEqual(["container", "container", "container", "database"]);
});

test("a decision of the flow splits the path, each way out named", () => {
  const flow = board("coffee-flow");
  for (const decision of flow.elements.filter((e) => e.type === "decision")) {
    const out = flow.edges.filter((l) => l.src === decision.id).map((l) => l.label);
    expect(out.sort()).toEqual(["no", "yes"]);
  }
});

test("the kanban works the story map's first release, which the map keeps whole", () => {
  const map = board("coffee-map");
  const first = map.elements.filter((e) => e.type === "story" && e.lane === "lane-1").map((e) => e.label);
  expect(first.length).toBeGreaterThan(1);
  expect(names(board("coffee-work"), "story")).toEqual([...first].sort());
});

test("each task of the kanban sits under a story, and one is blocked", () => {
  const work = board("coffee-work");
  const stories = new Set(work.elements.filter((e) => e.type === "story").map((e) => e.id));
  for (const task of work.elements.filter((e) => e.type === "task"))
    expect(stories.has(task.parent ?? "")).toBe(true);
  const blocker = work.elements.find((e) => e.type === "blocker");
  expect(work.edges.some((l) => l.src === blocker?.id)).toBe(true);
});

test("the retro gathers two points that say the same", () => {
  const groups = board("coffee-retro").elements.flatMap((e) => (e.group ? [e.group] : []));
  expect(groups.length).toBe(2);
  expect(new Set(groups).size).toBe(1);
});

test("cards are marked done on three boards at least, beside the kanban's Done (T617)", () => {
  const marked = boards.filter((b) => b.elements.some((e) => e.done));
  expect(marked.map((b) => b.id)).toEqual(["coffee-flow", "coffee-map", "coffee-retro"]);
});

test("a step of the story map holds several stories, in a release or across them (T617)", () => {
  const map = board("coffee-map");
  const under = (col: number) => map.elements.filter((e) => e.type === "story" && e.col === col);
  expect(under(1).length).toBe(2);
  expect(under(3).length).toBe(3);
  expect(under(3).filter((e) => e.lane === "lane-2").length).toBe(2);
});

test("the coffee shop fits the demo, which holds it", () => {
  expect(boards.length).toBeLessThanOrEqual(DEMO_LIMITS.boards);
  expect(boards.reduce((n, b) => n + b.elements.length, 0)).toBeLessThanOrEqual(DEMO_LIMITS.cards);
});
