/**
 * The card a template's board details (T653): laid once every board of the template is made, the card followed to
 * the id the template gave it, the same by the page (shippedCommands) and by `sideco init --template`.
 */
import { describe, expect, test } from "bun:test";
import { MODEL_VERSION } from "../../src/domain/export/model.ts";
import { type TemplateFile, templateCommands } from "../../src/domain/template.ts";
import { shippedCommands } from "../../src/domain/templates.ts";
import { table } from "../support.ts";

const model = (title: string, format: string, more: Record<string, unknown> = {}) => ({
  version: MODEL_VERSION,
  title,
  format,
  elements: [],
  edges: [],
  ...more,
});

const CONTEXT = model("Contexte", "c4-context", {
  elements: [
    { id: "Y1", type: "system", label: "Banque" },
    { id: "Y2", type: "system", label: "Sideco" },
  ],
});
const CONTAINERS = model("Conteneurs", "c4-container", { origin: "Y2", originLabel: "Sideco" });

// The board that details comes first: its card is on a board made after it.
const FILES: TemplateFile[] = [
  { name: "1-containers.model.json", model: CONTAINERS },
  { name: "2-context.model.json", model: CONTEXT },
];

const made = (script = "") => {
  const t = table(script);
  const { commands } = templateCommands(t.ws, FILES);
  for (const command of commands) t.do(command);
  return t;
};

describe("a template keeps the card each board details (T653)", () => {
  test("a card on a board made after it: the board details it once all are made", () => {
    const t = made();
    expect(t.board("conteneurs").origin).toBe("Y2");
  });

  test("a card given anew, as the project holds its id: the board details the card the template made", () => {
    const t = made(
      'board new "Ailleurs" --format c4-context --id ailleurs\nadd system "Paie"\nadd system "Stock"',
    );
    const sideco = t.board("contexte").elements.find((e) => e.label === "Sideco");
    expect(sideco?.id).not.toBe("Y2");
    expect(t.board("conteneurs").origin).toBe(sideco?.id);
  });

  test("a card the template does not hold, or of another name: the board comes without it", () => {
    for (const origin of [
      { origin: "Y9", originLabel: "Sideco" },
      { origin: "Y2", originLabel: "Paiements" },
      { origin: "Y2", originLabel: undefined },
    ]) {
      const t = table();
      const files = [{ ...FILES[0], model: { ...CONTAINERS, ...origin } }, FILES[1]] as TemplateFile[];
      for (const command of templateCommands(t.ws, files).commands) t.do(command);
      expect(t.board("conteneurs").origin).toBeUndefined();
    }
  });

  test("the page plans it as init does", () => {
    const tpl = { id: "t", name: "T", says: "", files: FILES };
    for (const ws of [
      table().ws,
      table('board new "A" --format c4-context --id a\nadd system "X"\nadd system "Y"').ws,
    ])
      expect(shippedCommands(ws, tpl)).toEqual(templateCommands(ws, FILES));
  });

  test("two boards that detail one card: the first keeps it, the template is still made", () => {
    const t = table();
    const files = [...FILES, { name: "3-again.model.json", model: { ...CONTAINERS, title: "Encore" } }];
    for (const command of templateCommands(t.ws, files).commands) t.do(command);
    expect(t.board("conteneurs").origin).toBe("Y2");
    expect(t.board("encore").origin).toBeUndefined();
  });
});
