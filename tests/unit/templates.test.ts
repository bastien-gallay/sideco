import { expect, test } from "bun:test";
import { findFormat } from "../../src/domain/formats.ts";
import { templateCommands } from "../../src/domain/template.ts";
import { findTemplate, shippedCommands, TEMPLATES } from "../../src/domain/templates.ts";
import { table } from "../support.ts";

test("Sideco ships two templates, Product and Design, each a set of empty boards (S52, D42)", () => {
  expect(TEMPLATES.map((tpl) => tpl.id)).toEqual(["product", "design"]);
  expect(findTemplate("design")?.name).toBe("Design");
  expect(findTemplate("coffee")).toBeUndefined();
});

for (const template of TEMPLATES)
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
