/**
 * Every story of a sliced story map is in one slice (S376, T362): the default
 * slice comes with the first and stays under the others; a story whose lane
 * names no slice is in it.
 */
import { describe, expect, test } from "bun:test";
import { describeBoard, describeCard, describeChanges } from "../../src/domain/digest.ts";
import type { Recorded } from "../../src/domain/events.ts";
import { fromModel, toModel } from "../../src/domain/export/model.ts";
import { layoutBoard, locate, vacancy } from "../../src/domain/layout/index.ts";
import { sliceOf } from "../../src/domain/slices.ts";
import { apply, emptyWorkspace, findBoard, findElement } from "../../src/domain/workspace.ts";
import { describeEvent } from "../../src/web/event-words.ts";
import { type Table, table } from "../support.ts";

const MAP = `
board new "Carte" --format story-map --id carte
add activity "Acheter" --col 1
add story "Recherche simple" --col 1
add story "Paiement" --col 1
`;

/** A story map with no story yet: its default slice may go. */
const EMPTY = 'board new "Carte" --format story-map --id carte\nadd activity "Acheter" --col 1';

/** From .sideco/boards.jsonl, board types-de-boards: the slice was drawn under all the stories. */
const TYPES_DE_BOARDS: Recorded[] = [
  {
    seq: 998,
    ts: "2026-11-18T18:04:38.385Z",
    actor: "human",
    event: "BoardCreated",
    board: "types-de-boards",
    title: "Types de boards",
    format: "story-map",
  },
  {
    seq: 1007,
    ts: "2026-11-18T18:04:50.379Z",
    actor: "human",
    event: "ElementAdded",
    board: "types-de-boards",
    id: "A1",
    type: "activity",
    label: "Concevoir un produit",
    col: 1,
    lane: "",
  },
  {
    seq: 1073,
    ts: "2026-11-18T18:10:34.961Z",
    actor: "human",
    event: "ElementAdded",
    board: "types-de-boards",
    id: "S1",
    type: "story",
    label: "Rendre plus fluide l'organisation des colonnes (ordre)",
    col: 1,
    lane: "",
  },
  {
    seq: 1080,
    ts: "2026-11-18T18:11:42.103Z",
    actor: "human",
    event: "ElementAdded",
    board: "types-de-boards",
    id: "S2",
    type: "story",
    label: "Améliorer le positionnement entre les activities et les tasks (hiérarchie)",
    col: 1,
    lane: "",
  },
  {
    seq: 41121,
    ts: "2026-12-03T12:34:09.034Z",
    actor: "agent",
    event: "SliceAdded",
    board: "types-de-boards",
    slice: "slice-1",
    label: "v0.2.0",
  },
] as Recorded[];

const slices = (t: Table): { id: string; label: string }[] => t.board().slices ?? [];
const story = (t: Table, id: string) => {
  const found = findElement(t.board(), id);
  if (!found) throw new Error(`no ${id}`);
  return found;
};

describe("the default slice", () => {
  test("comes with the first slice, under it, and with no name of its own", () => {
    const t = table(MAP);
    expect(slices(t)).toEqual([]);
    expect(sliceOf(t.board(), story(t, "S1"))).toBeUndefined();
    t.script('slice add "Décembre"');
    expect(slices(t)).toEqual([
      { id: "slice-1", label: "Décembre" },
      { id: "slice-0", label: "" },
    ]);
    expect(sliceOf(t.board(), story(t, "S1"))).toBe("slice-0");
  });

  test("a board left with it alone, unnamed, has no slice again", () => {
    const t = table(MAP).script('slice add "Décembre"\nslice rm slice-1');
    expect(slices(t)).toEqual([]);
  });

  test("the journal of a story map sliced before T362 puts every story in it, and its slice empty", () => {
    const journal = TYPES_DE_BOARDS;
    const ws = emptyWorkspace();
    for (const event of journal) apply(ws, event);
    const board = findBoard(ws, "types-de-boards");
    if (!board) throw new Error("no board");
    expect(board.slices).toEqual([
      { id: "slice-1", label: "v0.2.0" },
      { id: "slice-0", label: "" },
    ]);
    const stories = board.elements.filter((el) => el.type === "story");
    expect(stories.map((el) => sliceOf(board, el))).toEqual(["slice-0", "slice-0"]);
  });
});

describe("removing a slice", () => {
  test("is refused while it holds stories, the default one counting those of no slice", () => {
    const t = table(MAP).script('slice add "Décembre"');
    expect(() => t.script("slice rm slice-0")).toThrow(
      "slice slice-0 still has 2 stories (S1, S2): move them first",
    );
    t.script("slice rm slice-1");
    expect(slices(t)).toEqual([]);
  });

  test("without the default slice, a story of no slice is in the last one", () => {
    const t = table(EMPTY).script('slice add "Décembre"\nslice add "Plus tard"\nslice rm slice-0');
    t.script('add story "Recherche simple" --col 1\nadd story "Paiement" --col 1');
    expect(slices(t).map((slice) => slice.id)).toEqual(["slice-1", "slice-2"]);
    expect(sliceOf(t.board(), story(t, "S1"))).toBe("slice-2");
    expect(() => t.script("slice rm slice-2")).toThrow("slice slice-2 still has 2 stories");
  });
});

describe("naming a slice", () => {
  test("`slice rename` names it, the default one too; undo gives the name back", () => {
    const t = table(MAP).script('slice add "Décembre"');
    const mark = t.seq;
    t.script('slice rename slice-1 "Janvier"\nslice rename slice-0 "Livré"', "human");
    expect(slices(t)).toEqual([
      { id: "slice-1", label: "Janvier" },
      { id: "slice-0", label: "Livré" },
    ]);
    expect(describeChanges(t.events, mark).text).toContain('~ slice slice-0 named "Livré"');
    expect(describeEvent(t.events.at(-1) as never, "fr")).toBe("Tu nommes la tranche slice-0 « Livré »");
    t.do({ kind: "undo", board: "carte" }, "human");
    expect(slices(t).at(-1)).toEqual({ id: "slice-0", label: "" });
    expect(() => t.script('slice rename slice-9 "X"')).toThrow('no slice "slice-9"');
  });

  test("a model read back keeps the default slice's name, or its absence", () => {
    for (const script of [
      'slice add "Décembre"\nslice rename slice-0 "Livré"',
      'slice add "Décembre"\nslice rm slice-0',
    ]) {
      const t = table(EMPTY).script(script);
      const back = table();
      for (const command of fromModel(JSON.parse(JSON.stringify(toModel(t.board()))), "copie"))
        back.do(command);
      expect(slices(back)).toEqual(slices(t));
    }
  });
});

describe("a story in a slice", () => {
  test("`move --lane` sends a story to a slice and keeps its column; `add --lane` puts one there", () => {
    const t = table(MAP).script('slice add "Décembre"');
    t.script("move S2 --lane slice-1");
    expect(story(t, "S2")).toMatchObject({ col: 1, lane: "slice-1" });
    expect(t.events.at(-1)).toMatchObject({ event: "ElementMoved", id: "S2", col: 1, lane: "slice-1" });
    t.script('add story "Retour" --col 1 --lane slice-1');
    expect(story(t, "S3")).toMatchObject({ col: 1, lane: "slice-1" });
    expect(sliceOf(t.board(), story(t, "S1"))).toBe("slice-0");
  });

  test("before a card, a story takes that card's slice; a card of another slice is refused", () => {
    const t = table(MAP).script('slice add "Décembre"\nmove S2 --lane slice-1');
    t.script("move S1 --before S2");
    expect(story(t, "S1").lane).toBe("slice-1");
    t.script('add story "Retour" --col 1');
    expect(() => t.script("move S3 --before S1 --lane slice-0")).toThrow("S1 is not in slice slice-0");
  });

  test("only a story goes in a slice, and only one the board has", () => {
    const t = table(MAP).script('slice add "Décembre"');
    expect(() => t.script("move A1 --lane slice-1")).toThrow("only a story goes in a slice");
    expect(() => t.script("move S1 --lane slice-9")).toThrow('no slice "slice-9"');
    expect(() => table(MAP).script("move S1 --lane slice-1")).toThrow("slices: none");
  });

  test("undo sends the story back to the slice it was in", () => {
    const t = table(MAP).script('slice add "Décembre"');
    t.script("move S2 --lane slice-1", "human");
    t.do({ kind: "undo", board: "carte" }, "human");
    expect(sliceOf(t.board(), story(t, "S2"))).toBe("slice-0");
  });
});

describe("the slices told to the agent", () => {
  test("`sideco show` lists the stories of a column slice by slice, and a card says its slice", () => {
    const t = table(MAP).script('slice add "Décembre"\nmove S2 --lane slice-1');
    const shown = describeBoard(t.board()).split("\n");
    const at = (line: string) => shown.findIndex((said) => said.startsWith(line));
    expect(at('  slice slice-1 "Décembre"')).toBeLessThan(at("  S2"));
    expect(at("  S2")).toBeLessThan(at('  slice slice-0 "To sort" (default)'));
    expect(at('  slice slice-0 "To sort" (default)')).toBeLessThan(at("  S1"));
    expect(shown).toContain('slices: slice-1 "Décembre", slice-0 "To sort" (default)');
    expect(describeCard(t.board(), "S2")).toContain("  in col 1, slice slice-1");
  });
});

test("a model read back keeps each story in its slice", () => {
  const t = table(MAP).script('slice add "Décembre"\nmove S2 --lane slice-1');
  const back = table();
  for (const command of fromModel(JSON.parse(JSON.stringify(toModel(t.board()))), "copie")) back.do(command);
  const copy = back.board("copie");
  expect(copy.elements.filter((el) => el.type === "story").map((el) => [el.id, sliceOf(copy, el)])).toEqual([
    ["S1", "slice-0"],
    ["S2", "slice-1"],
  ]);
});

test("in the page, a drop finds the card before it in its own slice, and a card added finds room in the default slice", () => {
  const t = table(MAP).script('slice add "Décembre"\nmove S2 --lane slice-1\nadd story "Retour" --col 1');
  const scene = layoutBoard(t.board());
  const band = (id: string) => {
    const found = scene.bands.find((b) => b.kind === "slice" && b.id === id);
    if (!found) throw new Error(`no band ${id}`);
    return found;
  };
  const s3 = scene.cards.find((c) => c.id === "S3");
  if (!s3) throw new Error("no S3");
  // On S3's upper half, in the default slice: before S3, never before S2, which comes first in the board but sits in the slice above.
  expect(locate(t.board(), s3.x + 4, s3.y + 4)).toMatchObject({
    kind: "cell",
    col: 1,
    type: "story",
    before: "S3",
  });
  const room = vacancy(t.board(), { kind: "cell", col: 1, type: "story" });
  const below = band("slice-0");
  // Right under the default slice's own stack, not one counting the stories of the slice above.
  expect(room?.y).toBe(s3.y + s3.h);
  expect((room?.y ?? 0) + (room?.h ?? 0)).toBe(below.y + below.h);
  expect(band("slice-1").y).toBeLessThan(below.y);
});

describe("the slices in a model file (T364)", () => {
  const replayed = () => {
    const ws = emptyWorkspace();
    for (const event of TYPES_DE_BOARDS) apply(ws, event);
    const board = findBoard(ws, "types-de-boards");
    if (!board) throw new Error("no board");
    return board;
  };
  const storiesOf = (board: ReturnType<typeof replayed>) =>
    board.elements.filter((el) => el.type === "story").map((el) => sliceOf(board, el));

  test("written and read back, types-de-boards keeps every story in « To sort », its slice empty", () => {
    const model = JSON.parse(JSON.stringify(toModel(replayed())));
    expect(model.version).toBe(3);
    const back = table();
    for (const command of fromModel(model, "copie")) back.do(command);
    expect(back.board("copie").slices).toEqual([
      { id: "slice-1", label: "v0.2.0" },
      { id: "slice-0", label: "" },
    ]);
    expect(storiesOf(back.board("copie"))).toEqual(["slice-0", "slice-0"]);
  });

  test("a version 2 file, written before stories had a slice, has its default slice unsaid: it is kept", () => {
    const model = { ...JSON.parse(JSON.stringify(toModel(replayed()))), version: 2 };
    model.slices = [{ id: "slice-1", label: "v0.2.0" }];
    const back = table();
    for (const command of fromModel(model, "copie")) back.do(command);
    expect(back.board("copie").slices?.map((slice) => slice.id)).toEqual(["slice-1", "slice-0"]);
    expect(storiesOf(back.board("copie"))).toEqual(["slice-0", "slice-0"]);
  });
});
