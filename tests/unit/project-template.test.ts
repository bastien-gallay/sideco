import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs, tokenize } from "../../src/cli/args.ts";
import { exportAll } from "../../src/cli/export.ts";
import { readTemplate } from "../../src/cli/template.ts";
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
