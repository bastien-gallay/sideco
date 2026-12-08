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
