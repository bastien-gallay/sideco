import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { findFormat } from "../../src/domain/formats.ts";
import { membersOf } from "../../src/domain/groups.ts";
import { templateCommands } from "../../src/domain/template.ts";
import { findTemplate, shippedCommands, TEMPLATES } from "../../src/domain/templates.ts";
import { table } from "../support.ts";

test("Sideco ships three templates: Product and Design, empty, and the coffee shop, filled (S52, D42, T605)", () => {
  expect(TEMPLATES.map((tpl) => tpl.id)).toEqual(["product", "design", "coffee"]);
  expect(findTemplate("design")?.name).toBe("Design");
  expect(findTemplate("tea")).toBeUndefined();
});

for (const template of TEMPLATES.filter((tpl) => ["product", "design"].includes(tpl.id)))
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

test("the coffee template makes the demo's nine boards with their cards, details, piles, links and origins, not their notes (T605, T653, T672)", () => {
  const seed = table(readFileSync(join(import.meta.dir, "..", "..", "demo", "seed.sideco"), "utf8"));
  const t = table();
  const { boards, commands } = templateCommands(t.ws, findTemplate("coffee")?.files ?? []);
  for (const command of commands) t.do(command);
  expect(boards).toHaveLength(seed.ws.boards.length);
  seed.ws.boards.forEach((from, i) => {
    const made = t.board(boards[i] ?? "");
    expect(made.format).toBe(from.format);
    // Their details too, a class's properties, and the piles of the retro (T672).
    const kept = (e: (typeof from.elements)[number], b: typeof from) => [
      e.id,
      e.type,
      e.label,
      e.done === true,
      e.detail,
      membersOf(b, e.group).map((m) => m.id),
    ];
    expect(made.elements.map((e) => kept(e, made))).toEqual(from.elements.map((e) => kept(e, from)));
    expect(made.edges.length).toBe(from.edges.length);
    expect(made.origin).toBe(from.origin);
    expect(made.notes).toEqual([]);
  });
});

for (const template of TEMPLATES)
  test(`the page plans the ${template.id} template as init does, with no decide`, () => {
    for (const ws of [table().ws, table(`board new "Work" --format kanban --id work\nadd story "Un"`).ws])
      expect(shippedCommands(ws, template)).toEqual(templateCommands(ws, template.files));
  });
