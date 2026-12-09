/**
 * Ids of two letters (T412): a prefix is every capital of an id, so C12 and CT12
 * are two ids of two prefixes, each counted on its own. An id is given once per
 * prefix in the whole project. The ids of one letter stay as they are.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fromModel, toModel } from "../../src/domain/export/model.ts";
import { EVENT_STORMING } from "../../src/domain/formats/event-storming.ts";
import type { Format } from "../../src/domain/formats/types.ts";
import { FORMATS } from "../../src/domain/formats.ts";
import { idParts, isElementId } from "../../src/domain/ids.ts";
import { renumbering } from "../../src/domain/letters.ts";
import { parseInline } from "../../src/domain/markdown.ts";
import { sharedIds } from "../../src/domain/minting.ts";
import { apply } from "../../src/domain/workspace.ts";
import { T0, type Table, table } from "../support.ts";

/** A workshop of test: a container under CT beside a command under C. */
const TWO: Format = {
  ...EVENT_STORMING,
  id: "two-letters",
  types: [
    { ...(EVENT_STORMING.types.find((t) => t.id === "command") as Format["types"][number]) },
    {
      ...(EVENT_STORMING.types.find((t) => t.id === "command") as Format["types"][number]),
      id: "container",
      prefix: "CT",
    },
  ],
};
const formats = FORMATS as Format[];
beforeAll(() => {
  formats.push(TWO);
});
afterAll(() => {
  formats.splice(formats.indexOf(TWO), 1);
});

const BOARD = 'board new "Deux" --format two-letters --id deux';
const ids = (t: Table): string[] => t.board().elements.map((e) => e.id);

describe("an id of two letters", () => {
  test("is letters then a number: its prefix is every letter", () => {
    expect(idParts("CT12")).toEqual({ prefix: "CT", number: 12 });
    expect(idParts("E1")).toEqual({ prefix: "E", number: 1 });
    expect(["CT12", "DB1", "E1"].every(isElementId)).toBe(true);
    expect(["CTX1", "C01", "ct1", "C", "12"].some(isElementId)).toBe(false);
  });

  test("is minted under its prefix, C and CT each counted on its own", () => {
    const t = table(
      `${BOARD}\nadd container "API" --col 1\nadd command "Payer" --col 1\nadd container "Base" --col 2`,
    );
    expect(ids(t)).toEqual(["CT1", "C1", "CT2"]);
    expect(t.board().minted).toMatchObject({ CT: 2, C: 1 });
  });

  test("a chosen id takes its kind's prefix, whole, and is never given twice", () => {
    const t = table(`${BOARD}\nadd container "API" --col 1 --id CT7`);
    expect(ids(t)).toEqual(["CT7"]);
    expect(() => t.script('add container "Base" --col 1 --id C8')).toThrow(
      "a container id starts with CT, got C8",
    );
    expect(() => t.script('add command "Payer" --col 1 --id CT8')).toThrow(
      "a command id starts with C, got CT8",
    );
    t.script("rm CT7");
    expect(() => t.script('add container "API" --col 1 --id CT7')).toThrow("CT7 was already used");
    expect(t.do({ kind: "add", board: "deux", type: "container", label: "Suite", col: 1 })).toBe("CT8");
  });

  test("renumber and retype give the next of the prefix", () => {
    const t = table(`${BOARD}\nadd container "API" --col 1\nadd command "Payer" --col 1`);
    expect(t.do({ kind: "renumber", board: "deux", id: "CT1" })).toBe("CT2");
    expect(t.do({ kind: "renumber", board: "deux", id: "C1", type: "container" })).toBe("CT3");
    expect(ids(t)).toEqual(["CT2", "CT3"]);
  });

  test("renumber --all leaves ids under their kind's prefix, and settles one under another", () => {
    const t = table(`${BOARD}\nadd container "API" --col 1\nadd command "Payer" --col 1`);
    expect(renumbering(t.ws)).toEqual([]);
    apply(t.ws, {
      seq: t.ws.seq + 1,
      ts: T0,
      actor: "agent",
      event: "ElementAdded",
      board: "deux",
      id: "C9",
      type: "container",
      label: "Ancien",
      col: 1,
      lane: "",
    });
    expect(renumbering(t.ws)).toEqual([{ board: "deux", id: "C9", to: "CT2", why: "letter" }]);
  });

  test("a model read back keeps them, and goes on from them", () => {
    const t = table(`${BOARD}\nadd container "API" --col 1\nadd command "Payer" --col 1\nlink CT1 C1`);
    const model = JSON.parse(JSON.stringify(toModel(t.board())));
    const back = table();
    for (const command of fromModel(model, "copie")) back.do(command);
    expect(back.board("copie").elements.map((e) => e.id)).toEqual(["CT1", "C1"]);
    expect(back.board("copie").edges).toMatchObject([{ src: "CT1", dst: "C1" }]);
    expect(back.do({ kind: "add", board: "copie", type: "container", label: "Base", col: 1 })).toBe("CT2");
  });

  test("ids held twice are told in order of prefix, then number", () => {
    const t = table(`${BOARD}\nadd container "API" --col 1\nadd command "Payer" --col 1`);
    t.script('board new "Autre" --format two-letters --id autre');
    for (const [id, type] of [
      ["CT1", "container"],
      ["C1", "command"],
    ] as const)
      apply(t.ws, {
        seq: t.ws.seq + 1,
        ts: T0,
        actor: "agent",
        event: "ElementAdded",
        board: "autre",
        id,
        type,
        label: id,
        col: 1,
        lane: "",
      });
    expect(sharedIds(t.ws).map((s) => s.id)).toEqual(["C1", "CT1"]);
  });

  test("#CT12 in a note is a card, as #C12 is", () => {
    const cards = parseInline("voir #CT12 et #C12").flatMap((one) =>
      one.kind === "card" ? [String(one.id)] : [],
    );
    expect(cards).toEqual(["CT12", "C12"]);
  });
});

test("no reader of an id takes its first letter for its prefix: idParts says it (T412)", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? files(path) : path.endsWith(".ts") ? [path] : [];
    });
  const found = files("src").flatMap((path) =>
    readFileSync(path, "utf8")
      .split("\n")
      .map((line, i) => ({ path, line: i + 1, text: line }))
      .filter(({ text }) => /\bid\w*\.(charAt\(0\)|slice\(1\)|\[0\])|letter = id/.test(text)),
  );
  expect(found).toEqual([]);
});
