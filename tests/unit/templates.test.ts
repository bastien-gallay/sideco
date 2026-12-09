import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { findFormat } from "../../src/domain/formats.ts";
import { templateCommands } from "../../src/domain/template.ts";
import { findTemplate, shippedCommands, TEMPLATES } from "../../src/domain/templates.ts";
import { table } from "../support.ts";

test("Sideco ships three templates: Product and Design, empty, and the coffee shop, filled (S52, D42, T605)", () => {
  expect(TEMPLATES.map((tpl) => tpl.id)).toEqual(["product", "design", "coffee"]);
  expect(findTemplate("design")?.name).toBe("Design");
  expect(findTemplate("tea")).toBeUndefined();
});

const EMPTY = TEMPLATES.filter((tpl) => tpl.id !== "coffee");

for (const template of EMPTY)
  test(`the ${template.id} template makes its boards on a new project, each of a known workshop, none with a card`, () => {
    const t = table();
    const { boards, commands } = templateCommands(t.ws, template.files);
    for (const command of commands) t.do(command);
    for (const id of boards) {
      expect(findFormat(t.board(id).format)).toBeDefined();
      expect(t.board(id).elements).toEqual([]);
    }
  });

test("the boards of each template, in order", () => {
  const boardsOf = (id: string) => templateCommands(table().ws, findTemplate(id)?.files ?? []).boards;
  expect(boardsOf("product")).toEqual(["journey", "work", "what-next"]);
  expect(boardsOf("design")).toEqual(["context", "domain", "paths"]);
});

test("the coffee template makes the demo's eight boards with their cards and links, not their notes (T605)", () => {
  const seed = table(readFileSync(join(import.meta.dir, "..", "..", "demo", "seed.sideco"), "utf8"));
  const t = table();
  const { boards, commands } = templateCommands(t.ws, findTemplate("coffee")?.files ?? []);
  for (const command of commands) t.do(command);
  expect(boards).toHaveLength(seed.ws.boards.length);
  seed.ws.boards.forEach((from, i) => {
    const made = t.board(boards[i] ?? "");
    expect(made.format).toBe(from.format);
    expect(made.elements.map((e) => [e.id, e.type, e.label])).toEqual(
      from.elements.map((e) => [e.id, e.type, e.label]),
    );
    expect(made.edges.length).toBe(from.edges.length);
    expect(made.notes).toEqual([]);
  });
});

for (const template of TEMPLATES)
  test(`the page plans the ${template.id} template as init does, with no decide`, () => {
    for (const ws of [table().ws, table(`board new "Work" --format kanban --id work\nadd story "Un"`).ws])
      expect(shippedCommands(ws, template)).toEqual(templateCommands(ws, template.files));
  });

test("the page gives an id anew on one board of a template, and not again on the next (T605)", () => {
  const story = (id: string) => ({
    version: 4,
    title: id,
    format: "kanban",
    elements: [{ id, type: "story", label: id, lane: "todo" }],
    edges: [],
  });
  const template = {
    id: "two",
    name: "Two",
    says: "",
    files: [
      { name: "1-a.model.json", model: story("S1") },
      { name: "2-b.model.json", model: story("S2") },
    ],
  };
  const ws = table(`board new "Work" --format kanban --id work\nadd story "Un"`).ws;
  const { commands } = shippedCommands(ws, template);
  const ids = commands.flatMap((c) => (c.kind === "add" ? [c.id] : []));
  expect(new Set(ids).size).toBe(ids.length);
  expect({ commands }).toEqual({ commands: templateCommands(ws, template.files).commands });
});
