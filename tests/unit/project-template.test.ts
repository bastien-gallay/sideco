import { expect, spyOn, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs, tokenize } from "../../src/cli/args.ts";
import { exportAll } from "../../src/cli/export.ts";
import { readTemplate } from "../../src/cli/template.ts";
import { type Model, toModel } from "../../src/domain/export/model.ts";
import type { Board } from "../../src/domain/model.ts";
import { templateCommands } from "../../src/domain/template.ts";
import { FLOW, IMPACT_EFFORT, KANBAN, table } from "../support.ts";

const args = (line: string) => parseArgs(tokenize(line));
const fresh = () => mkdtempSync(join(tmpdir(), "sideco-own-template-"));

test("a project exported whole is a template: its boards come back, in the project's order (T376)", () => {
  const project = table(`${KANBAN}\n${FLOW}\n${IMPACT_EFFORT}`).ws;
  const dir = fresh();
  exportAll(project, args(`--all -o ${dir}`));
  expect(readTemplate(dir).map((f) => f.name)).toEqual([
    "1-sprint.model.json",
    "2-livraison.model.json",
    "3-priorites.model.json",
  ]);
  const { boards } = templateCommands(table().ws, readTemplate(dir), "agent");
  expect(boards).toEqual(["sprint-12", "livraison", "priorites"]);
});

test("a project of ten boards or more keeps its order: the numbers are counted, not spelt (T376)", () => {
  const many = Array.from({ length: 11 }, (_, i) => `board new "B${i}" --format kanban --id b${i}`).join(
    "\n",
  );
  const dir = fresh();
  exportAll(table(many).ws, args(`--all -o ${dir}`));
  const names = readTemplate(dir).map((f) => f.name);
  expect(names.slice(8, 11)).toEqual(["9-b8.model.json", "10-b9.model.json", "11-b10.model.json"]);
});

test("a project is exported whole only as model files, into a folder (T376)", () => {
  const ws = table(KANBAN).ws;
  expect(() => exportAll(ws, args(`--all --format md -o ${fresh()}`))).toThrow(/model files, not md/);
  expect(() => exportAll(ws, args("--all --format json"))).toThrow(/--all writes a folder: -o DIR/);
});

test("a folder that holds a template already is refused: its files would mix with the new ones (T376)", () => {
  const dir = fresh();
  writeFileSync(join(dir, "README.md"), "# about");
  exportAll(table(KANBAN).ws, args(`--all -o ${dir}`));
  expect(() => exportAll(table(FLOW).ws, args(`--all -o ${dir}`))).toThrow(/holds model files already/);
});

test("a project with no board, or one board named, is no template to write (T376)", () => {
  expect(() => exportAll(table().ws, args(`--all -o ${fresh()}`))).toThrow(/no board to write/);
  expect(() => exportAll(table(KANBAN).ws, args(`sprint --all -o ${fresh()}`))).toThrow(/every board/);
});

test("each model file ends its line, as export --format json writes it (T376)", () => {
  const dir = fresh();
  exportAll(table(KANBAN).ws, args(`--all -o ${dir}`));
  expect(readFileSync(join(dir, "1-sprint.model.json"), "utf8").endsWith("}\n")).toBe(true);
});

test("a board whose cards cite images is said: the images do not go with the template (T376)", () => {
  const said = spyOn(console, "error").mockImplementation(() => {});
  try {
    exportAll(
      table(KANBAN).script(`detail T1 "![](files/${"ab".repeat(32)}.png)"`).ws,
      args(`--all -o ${fresh()}`),
    );
    expect(said.mock.calls.flat().join("\n")).toMatch(/sprint cites 1 image/);
  } finally {
    said.mockRestore();
  }
});

test("--empty keeps each board, its lanes and its question, and leaves its cards and links out (T376, N780)", () => {
  const dir = fresh();
  const project = table(`${KANBAN}\nlane doing "En cours"\n${FLOW}`).ws;
  exportAll(project, args(`--all --empty -o ${dir}`));
  const [sprint, livraison] = readTemplate(dir).map((f) => f.model as Model);
  expect(sprint).toMatchObject({ title: "Sprint 12", format: "kanban", elements: [], edges: [] });
  expect(sprint?.lanes).toEqual({ doing: "En cours" });
  expect(toModel(project.boards[0] as Board).elements.length).toBeGreaterThan(0);
  expect(livraison).toMatchObject({ format: "flow", elements: [], edges: [] });
});
