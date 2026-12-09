import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { UsageError } from "../../src/cli/args.ts";
import { fromTemplate, readTemplate } from "../../src/cli/template.ts";
import type { Command } from "../../src/domain/commands.ts";
import { toModel } from "../../src/domain/export/model.ts";
import { KANBAN, table } from "../support.ts";

/** A folder holding these files, each written as JSON unless it is a string. */
function folder(files: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), "sideco-template-"));
  for (const [name, body] of Object.entries(files))
    writeFileSync(join(dir, name), typeof body === "string" ? body : JSON.stringify(body));
  return dir;
}

const SPRINT = toModel(table(KANBAN).board());

test("a template folder is read in the order of its file names, its model files only", () => {
  const dir = folder({ "2-b.model.json": SPRINT, "1-a.model.json": SPRINT, "README.md": "# about" });
  expect(readTemplate(dir).map((f) => f.name)).toEqual(["1-a.model.json", "2-b.model.json"]);
});

test("a folder without a model file, or a name that is no folder, is refused and says what a template is", () => {
  expect(() => readTemplate(folder({ "README.md": "# about" }))).toThrow(UsageError);
  expect(() => readTemplate(join(tmpdir(), "no-such-template-folder"))).toThrow(
    /is not a template: product or design or coffee, or a folder of \.model\.json files/,
  );
});

test("a template Sideco ships is taken by its name, unless a folder of that name is here", () => {
  expect(readTemplate("product").map((f) => f.name)).toEqual([
    "1-journey.model.json",
    "2-work.model.json",
    "3-next.model.json",
  ]);
  const here = folder({ "x.model.json": SPRINT });
  expect(readTemplate(here).map((f) => f.name)).toEqual(["x.model.json"]);
});

test("a folder of the project named as a template, with no model in it, does not hide that template", () => {
  const project = mkdtempSync(join(tmpdir(), "sideco-project-"));
  mkdirSync(join(project, "design"));
  const before = process.cwd();
  process.chdir(project);
  try {
    expect(readTemplate("design")).toHaveLength(3);
  } finally {
    process.chdir(before);
  }
});

test("an empty template path is refused with the usage", () => {
  expect(() => readTemplate("")).toThrow("usage: sideco init --template NAME|DIR");
});

test("a model file that is not JSON is refused by its name", () => {
  expect(() => readTemplate(folder({ "a.model.json": "{ not json" }))).toThrow(/a\.model\.json is not JSON/);
});

test("the boards of a template are sent in one batch, and named with their links", async () => {
  const sent: Command[][] = [];
  const said = await fromTemplate(
    folder({ "a.model.json": SPRINT }),
    table().ws,
    "agent",
    async (commands) => {
      sent.push(commands);
      return { seq: 7 };
    },
  );
  expect(sent).toHaveLength(1);
  expect(said).toBe("made 1 board from the template (seq 7): sprint-12");
});

test("init with a template says where the page opens its boards (T606)", async () => {
  const said = await fromTemplate(
    folder({ "a.model.json": SPRINT }),
    table().ws,
    "agent",
    async () => ({ seq: 7 }),
    "http://127.0.0.1:4747/w/cafe-1a2b3c",
  );
  expect(said.split("\n")).toEqual([
    "made 1 board from the template (seq 7): sprint-12",
    "open them at http://127.0.0.1:4747/w/cafe-1a2b3c, or run sideco open",
  ]);
});
