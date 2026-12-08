import { expect, test } from "bun:test";
import { CommandError } from "../../src/domain/commands.ts";
import { toModel } from "../../src/domain/export/model.ts";
import { templateCommands } from "../../src/domain/template.ts";
import { KANBAN, table } from "../support.ts";

/** A story map whose story is S1, as a kanban's first story would be. */
const MAP = `board new "Parcours" --format story-map --id parcours
add activity "Acheter" --col 1
add step "Choisir" --col 1
add story "Voir le catalogue" --col 1
link J1 S1`;

const STORIES = `board new "Stories" --format kanban --id stories
add story "Payer"
add task "Brancher la banque" --from S1`;

/** A template's files, as `sideco export --format json` writes each board. */
const filesOf = (...scripts: string[]) =>
  scripts.map((script, i) => ({ name: `${i + 1}.model.json`, model: toModel(table(script).board()) }));

test("each file of a template becomes a board, in one batch, under the slug of its title", () => {
  const t = table();
  const { boards, commands } = templateCommands(t.ws, filesOf(MAP, KANBAN));
  for (const command of commands) t.do(command);
  expect(boards).toEqual(["parcours", "sprint-12"]);
  expect(t.board("parcours").elements.map((e) => e.id)).toEqual(["A1", "J1", "S1"]);
  expect(t.board("sprint-12").format).toBe("kanban");
});

test("an id is given once in the project: a second board's S1 takes the next free id, its links and parts follow", () => {
  const t = table();
  for (const command of templateCommands(t.ws, filesOf(MAP, STORIES)).commands) t.do(command);
  const stories = t.board("stories");
  expect(stories.elements.map((e) => e.id)).toEqual(["S2", "T1"]);
  expect(stories.elements.find((e) => e.id === "T1")?.parent).toBe("S2");
  expect(t.board("parcours").edges).toEqual([expect.objectContaining({ src: "J1", dst: "S1" })]);
});

test("in a project that is not empty, a board id or a card id already held is given anew", () => {
  const t = table(MAP);
  const { boards, commands } = templateCommands(t.ws, filesOf(MAP));
  for (const command of commands) t.do(command);
  expect(boards).toEqual(["parcours-2"]);
  expect(t.board("parcours-2").elements.map((e) => e.id)).toEqual(["A2", "J2", "S2"]);
  expect(t.board("parcours-2").edges).toEqual([expect.objectContaining({ src: "J2", dst: "S2" })]);
});

test("a model with no title makes its board under its file's name, extensions left out", () => {
  const model = { ...toModel(table(KANBAN).board()), title: undefined };
  expect(templateCommands(table().ws, [{ name: "sprint.model.json", model }]).boards).toEqual(["sprint"]);
});

test("the workspace given is left as it was: the boards are only planned", () => {
  const t = table();
  templateCommands(t.ws, filesOf(MAP, KANBAN));
  expect(t.ws.boards).toEqual([]);
});

test("a file that is not a model is refused by its name, and nothing is planned", () => {
  const t = table();
  const files = [...filesOf(MAP), { name: "broken.model.json", model: [] }];
  expect(() => templateCommands(t.ws, files)).toThrow(
    new CommandError("broken.model.json: a model file is a JSON object"),
  );
});

test("a template with no file is refused", () => {
  expect(() => templateCommands(table().ws, [])).toThrow(CommandError);
});
