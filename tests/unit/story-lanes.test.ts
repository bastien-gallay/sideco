/**
 * A story map's lanes (T404): the kanban's lanes across the columns. The story
 * map's own lane, "To sort", stays under the others; a story whose lane names
 * none is in it. The slices written before T404 read as lanes.
 */
import { describe, expect, test } from "bun:test";
import { describeBoard, describeCard, describeChanges } from "../../src/domain/digest.ts";
import type { Recorded } from "../../src/domain/events.ts";
import { fromModel, toModel } from "../../src/domain/export/model.ts";
import { lanesOf } from "../../src/domain/formats.ts";
import { layoutBoard, locate, vacancy } from "../../src/domain/layout/index.ts";
import { bandMarkup } from "../../src/domain/render/svg.ts";
import { laneOfStory, storyLaneName } from "../../src/domain/story-lanes.ts";
import { apply, type Board, emptyWorkspace, findBoard, findElement } from "../../src/domain/workspace.ts";
import { offersAt } from "../../src/web/story-lane-offers.ts";
import { KANBAN, type Table, table } from "../support.ts";

const MAP = `
board new "Carte" --format story-map --id carte
add activity "Acheter" --col 1
add story "Recherche simple" --col 1
add story "Paiement" --col 1
`;

/** A story map with no story yet: its own lane may go. */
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

const replay = (events: readonly Recorded[], id = "types-de-boards"): Board => {
  const ws = emptyWorkspace();
  for (const event of events) apply(ws, event);
  const board = findBoard(ws, id);
  if (!board) throw new Error("no board");
  return board;
};
const at = (seq: number, e: Record<string, unknown>): Recorded =>
  ({ seq, ts: "2026-12-03T13:00:00.000Z", actor: "agent", board: "types-de-boards", ...e }) as Recorded;

/** The lanes of a board, each with its name as the agent reads it. */
const lanes = (board: Board): [string, string][] =>
  lanesOf(board).map((lane) => [lane, storyLaneName(board, lane, "en")]);
const story = (t: Table, id: string) => {
  const found = findElement(t.board(), id);
  if (!found) throw new Error(`no ${id}`);
  return found;
};
const copied = (board: Board): Board => {
  const back = table();
  for (const command of fromModel(JSON.parse(JSON.stringify(toModel(board))), "copie")) back.do(command);
  return back.board("copie");
};

describe("a story map's lanes", () => {
  test("its own lane, To sort, is there from the start; a story is in it", () => {
    const t = table(MAP);
    expect(lanes(t.board())).toEqual([["to-sort", "To sort"]]);
    expect(storyLaneName(t.board(), "to-sort", "fr")).toBe("À trier");
  });

  test("`lane add` puts a lane above To sort, or before another; a kanban's still goes last", () => {
    const t = table(MAP);
    expect(t.do({ kind: "add-lane", board: "carte", label: "Lot 1" })).toBe("lane-1");
    expect(t.events.at(-1)).toMatchObject({ event: "LaneAdded", lane: "lane-1", before: "to-sort" });
    t.script('lane add "Plus tard"\nlane add "Lot 2" --before lane-2');
    expect(lanes(t.board())).toEqual([
      ["lane-1", "Lot 1"],
      ["lane-3", "Lot 2"],
      ["lane-2", "Plus tard"],
      ["to-sort", "To sort"],
    ]);
    const kanban = table(KANBAN).script('lane add "Bloqué"');
    expect(lanesOf(kanban.board()).at(-1)).toBe("lane-1");
  });

  test("To sort put first: a lane moved or added to the end goes to the end, not above To sort (T679)", () => {
    const t = table(MAP).script('lane add "Lot 1"\nlane add "Lot 2"\nlane move to-sort --before lane-1');
    t.do({ kind: "move-lane", board: "carte", lane: "lane-1" });
    expect(lanesOf(t.board())).toEqual(["to-sort", "lane-2", "lane-1"]);
    t.script('lane add "Lot 3"');
    expect(lanesOf(t.board()).at(-1)).toBe("lane-3");
  });

  test("`slice add`, `slice rename` and `slice rm` still work, as lane commands, for one version", () => {
    const t = table(MAP).script(
      'slice add "Lot 1"\nslice rename lane-1 "Janvier"\nslice add "Vite"\nslice rm lane-2',
    );
    expect(lanes(t.board())).toEqual([
      ["lane-1", "Janvier"],
      ["to-sort", "To sort"],
    ]);
  });

  test("a lane that holds stories stays, To sort counting those of no lane; one lane is always left", () => {
    const t = table(MAP).script('lane add "Décembre"');
    expect(() => t.script("lane rm to-sort")).toThrow("lane to-sort still has 2 cards (S1, S2)");
    t.script("lane rm lane-1");
    expect(lanesOf(t.board())).toEqual(["to-sort"]);
    expect(() => table(EMPTY).script("lane rm to-sort")).toThrow("keeps at least one lane");
  });

  test("without To sort, a story of no lane is in the last one", () => {
    const t = table(EMPTY).script('lane add "Décembre"\nlane add "Plus tard"\nlane rm to-sort');
    t.script('add story "Recherche simple" --col 1\nadd story "Paiement" --col 1');
    expect(lanesOf(t.board())).toEqual(["lane-1", "lane-2"]);
    expect(laneOfStory(t.board(), story(t, "S1"))).toBe("lane-2");
    expect(() => t.script("lane rm lane-2")).toThrow("lane lane-2 still has 2 cards");
  });

  test("named, To sort too, and undone: To sort says its word again", () => {
    const t = table(MAP).script('lane add "Décembre"');
    const mark = t.seq;
    t.script('lane lane-1 "Janvier"\nlane to-sort "Livré"', "human");
    expect(lanes(t.board())).toEqual([
      ["lane-1", "Janvier"],
      ["to-sort", "Livré"],
    ]);
    expect(describeChanges(t.events, mark).text).toContain('lane to-sort named "Livré"');
    t.do({ kind: "undo", board: "carte" }, "human");
    expect(lanes(t.board()).at(-1)).toEqual(["to-sort", "To sort"]);
    expect(() => t.script('lane lane-9 "X"')).toThrow(
      'Story Mapping has no lane "lane-9" (lanes: lane-1, to-sort)',
    );
  });

  test("undo removes the lane added, and puts back the one removed, in its place and under its name", () => {
    const t = table(MAP).script('lane add "Lot 1"\nlane add "Lot 2"', "human");
    t.do({ kind: "undo", board: "carte" }, "human");
    expect(lanesOf(t.board())).toEqual(["lane-1", "to-sort"]);
    t.script('lane add "Lot 3"\nlane rm lane-1', "human");
    t.do({ kind: "undo", board: "carte" }, "human");
    expect(lanes(t.board())).toEqual([
      ["lane-1", "Lot 1"],
      ["lane-3", "Lot 3"],
      ["to-sort", "To sort"],
    ]);
  });
});

describe("a story in a lane", () => {
  test("`move --lane` sends a story to a lane and keeps its column; `add --lane` puts one there", () => {
    const t = table(MAP).script('lane add "Décembre"');
    t.script("move S2 --lane lane-1");
    expect(story(t, "S2")).toMatchObject({ col: 1, lane: "lane-1" });
    t.script('add story "Retour" --col 1 --lane lane-1');
    expect(story(t, "S3")).toMatchObject({ col: 1, lane: "lane-1" });
    expect(laneOfStory(t.board(), story(t, "S1"))).toBe("to-sort");
  });

  test("before a card, a story takes that card's lane; a card of another lane is refused", () => {
    const t = table(MAP).script('lane add "Décembre"\nmove S2 --lane lane-1');
    t.script("move S1 --before S2");
    expect(story(t, "S1").lane).toBe("lane-1");
    t.script('add story "Retour" --col 1');
    expect(() => t.script("move S3 --before S1 --lane to-sort")).toThrow("S1 is not in lane to-sort");
  });

  test("only a story goes in a lane, and only one the board has", () => {
    const t = table(MAP).script('lane add "Décembre"');
    expect(() => t.script("move A1 --lane lane-1")).toThrow("only a story goes in a lane");
    expect(() => t.script("move S1 --lane lane-9")).toThrow('no lane "lane-9"');
    expect(() => table(MAP).script("move S1 --lane lane-1")).toThrow("(lanes: to-sort)");
  });

  test("undo sends the story back to the lane it was in", () => {
    const t = table(MAP).script('lane add "Décembre"');
    t.script("move S2 --lane lane-1", "human");
    t.do({ kind: "undo", board: "carte" }, "human");
    expect(laneOfStory(t.board(), story(t, "S2"))).toBe("to-sort");
  });
});

describe("the lanes on the board", () => {
  test("a single lane draws no band: a story map keeps its row of stories", () => {
    const scene = layoutBoard(table(MAP).board());
    expect(scene.bands.some((b) => b.kind === "row" && b.id === "story")).toBe(true);
    expect(scene.bands.some((b) => b.kind === "slice")).toBe(false);
  });

  test("two lanes cut the story row into bands, each holding its stories", () => {
    const t = table(MAP);
    const stories = layoutBoard(t.board()).bands.find((b) => b.kind === "row" && b.id === "story");
    if (!stories) throw new Error("no story row");
    t.script('lane add "Lot 1"\nlane add "Lot 2"\nmove S1 --lane lane-2');
    const after = layoutBoard(t.board(), "fr");
    expect(after.bands.some((b) => b.kind === "row" && b.id === "story")).toBe(false);
    const [first, second, rest] = after.bands.filter((b) => b.kind === "slice");
    expect(first).toMatchObject({ id: "lane-1", label: "Lot 1", x: 0, y: stories.y, w: after.width });
    expect(second?.y).toBe((first?.y ?? 0) + (first?.h ?? 0));
    expect(rest).toMatchObject({ id: "to-sort", label: "À trier" });
    const card = after.cards.find((c) => c.id === "S1");
    if (!card || !second) throw new Error("no story or no band");
    expect(card.y).toBeGreaterThanOrEqual(second.y);
    expect(card.y + card.h).toBeLessThanOrEqual(second.y + second.h);
    const markup = bandMarkup(first ?? second);
    expect(markup).toContain('class="band band-slice"');
  });

  test("a lane's name is written at the top of its lane, across it, its stories under it (T609)", () => {
    const t = table(MAP).script(
      'lane add "v0.6.0 · ateliers : séquence, modèles de projet, fil rouge"\nmove S1 --lane lane-1',
    );
    const scene = layoutBoard(t.board());
    const band = scene.bands.find((b) => b.kind === "slice" && b.id === "lane-1");
    const story = scene.cards.find((c) => c.id === "S1");
    if (!band || !story) throw new Error("no lane or no story");
    const markup = bandMarkup(band);
    const y = Number(/<text class="slice-label"[^>]*y="([\d.]+)"/.exec(markup)?.[1]);
    expect(y).toBeGreaterThan(band.y);
    // The name's line is clear of the stories: they start under it.
    expect(story.y).toBeGreaterThanOrEqual(y + 8);
    expect(story.y + story.h).toBeLessThanOrEqual(band.y + band.h);
    // Out of the margin, its line is the lane's top: a card carried or added there lands in that lane.
    for (const moving of ["S2", undefined])
      expect(locate(t.board(), story.x + 10, band.y + 10, moving)).toMatchObject({
        kind: "cell",
        lane: "lane-1",
      });
    // A new story's room, in To sort, starts under its name.
    const sort = scene.bands.find((b) => b.kind === "slice" && b.id === "to-sort");
    const room = vacancy(t.board(), { kind: "cell", col: 2, type: "story" });
    expect(room?.y).toBeGreaterThanOrEqual((sort?.y ?? 0) + (sort?.head ?? 0));
  });

  test("in the page, a drop finds the card before it in its own lane, and a card added finds room in To sort", () => {
    const t = table(MAP).script('lane add "Décembre"\nmove S2 --lane lane-1\nadd story "Retour" --col 1');
    const scene = layoutBoard(t.board());
    const band = (id: string) => {
      const found = scene.bands.find((b) => b.kind === "slice" && b.id === id);
      if (!found) throw new Error(`no band ${id}`);
      return found;
    };
    const s3 = scene.cards.find((c) => c.id === "S3");
    if (!s3) throw new Error("no S3");
    expect(locate(t.board(), s3.x + 4, s3.y + 4)).toMatchObject({
      kind: "cell",
      col: 1,
      type: "story",
      before: "S3",
    });
    const room = vacancy(t.board(), { kind: "cell", col: 1, type: "story" });
    const below = band("to-sort");
    expect(room?.y).toBe(s3.y + s3.h);
    expect((room?.y ?? 0) + (room?.h ?? 0)).toBe(below.y + below.h);
    expect(band("lane-1").y).toBeLessThan(below.y);
    // Asked in a version, the room is that version's, under its last story (T677).
    const s2 = scene.cards.find((c) => c.id === "S2");
    const there = vacancy(t.board(), { kind: "cell", col: 1, type: "story", lane: "lane-1" });
    expect(there?.y).toBe((s2?.y ?? 0) + (s2?.h ?? 0));
    expect((there?.y ?? 0) + (there?.h ?? 0)).toBe(band("lane-1").y + band("lane-1").h);
  });
});

describe("the lanes told to the agent", () => {
  test("`sideco show` lists the stories of a column lane by lane, and a card says its lane", () => {
    const t = table(MAP).script('lane add "Décembre"\nmove S2 --lane lane-1');
    const shown = describeBoard(t.board()).split("\n");
    const line = (said: string) => shown.findIndex((one) => one.startsWith(said));
    expect(line('  lane lane-1 "Décembre"')).toBeLessThan(line("  S2"));
    expect(line("  S2")).toBeLessThan(line('  lane to-sort "To sort" (default)'));
    expect(line('  lane to-sort "To sort" (default)')).toBeLessThan(line("  S1"));
    expect(shown).toContain('lanes: lane-1 "Décembre", to-sort "To sort" (default)');
    expect(describeCard(t.board(), "S2")).toContain("  in col 1, lane lane-1");
  });

  test("`sideco show` says each version's description once, under the lanes, and in its lane alone (T637)", () => {
    const t = table(MAP).script(
      'lane add "Décembre"\nmove S2 --lane lane-1\nlane add "Janvier"\nlane hint lane-2 "Payer en 1 clic"',
    );
    // Written over two lines, it is said on one.
    t.script('lane hint lane-1 "Trouver un livre"');
    const board = { ...t.board(), hints: { ...t.board().hints, "lane-1": "Trouver un livre\nen 2 min" } };
    const shown = describeBoard(board);
    expect(shown.split("\n")).toContain("  lane-1: Trouver un livre en 2 min");
    // A version with no story yet says it too.
    expect(shown.split("\n")).toContain("  lane-2: Payer en 1 clic");
    expect(shown.split("Trouver un livre").length).toBe(2);
    expect(describeBoard(board, { lane: "lane-1" }).split("\n")).toContain("for: Trouver un livre en 2 min");
  });

  test("the changes say the lane added above To sort", () => {
    const t = table(MAP);
    const mark = t.seq;
    t.script('lane add "Lot 1"', "human");
    expect(describeChanges(t.events, mark).text).toContain('+ lane lane-1 "Lot 1" added before to-sort');
  });
});

describe("a lane's line of name, after T609 (T620)", () => {
  const LONG = "v0.6.0 · ateliers : séquence, modèles de projet, fil rouge, site";
  const lanes = () =>
    table(MAP).script(`lane add "${LONG}"\nlane add "v0.7.0 · finition"\nmove S1 --lane lane-1`);

  test("its line has one ground, from the margin's start to the lane's end, open or folded", () => {
    for (const folded of [new Set<string>(), new Set(["lane-1", "lane-2"])]) {
      for (const band of layoutBoard(lanes().board(), "en", { folded }).bands) {
        if (band.kind !== "slice") continue;
        const markup = bandMarkup(band);
        const grounds = [...markup.matchAll(/<rect class="slice-head"[^>]*>/g)].map((m) => m[0]);
        expect(grounds).toHaveLength(1);
        const at = (k: string) => Number(new RegExp(` ${k}="([\\d.]+)"`).exec(grounds[0] ?? "")?.[1]);
        const line = Number(/<text class="slice-label"[^>]*y="([\d.]+)"/.exec(markup)?.[1]);
        expect(at("x")).toBe(0);
        expect(at("width")).toBe(band.x + band.w);
        expect(at("y")).toBeLessThanOrEqual(line - 13);
        expect(at("y") + at("height")).toBeGreaterThanOrEqual(line + 4);
      }
    }
  });

  test("a folded activity is drawn over the lanes' lines of name, its upright name whole", () => {
    const bands = layoutBoard(lanes().board(), "en", { folded: new Set(["A1"]) }).bands;
    const activity = bands.findIndex((b) => b.kind === "activity" && b.folded);
    expect(activity).toBeGreaterThan(-1);
    for (const [i, b] of bands.entries()) if (b.kind === "slice") expect(i).toBeLessThan(activity);
  });

  test("a folded lane offers no button by its name, clear of which none would fit: it is opened first", () => {
    const t = lanes();
    const bands = layoutBoard(t.board(), "en", { folded: new Set(["lane-1", "lane-2"]) }).bands;
    const offers = (lane: string) =>
      offersAt(t.board(), { kind: "lane-name", lane }, "en", undefined, bands).map((o) => o.type);
    expect(offers("lane-1")).toEqual([]);
    expect(offers("lane-2")).toEqual([]);
    expect(offers("to-sort")).toEqual([]);
    expect(
      offersAt(
        t.board(),
        { kind: "lane-name", lane: "lane-1" },
        "en",
        undefined,
        layoutBoard(t.board()).bands,
      ).map((o) => o.type),
    ).toEqual(["lane"]);
  });
});

describe("the slices written before T404, read as lanes", () => {
  test("types-de-boards keeps its state: every story in To sort, v0.2.0 empty, To sort last", () => {
    const board = replay(TYPES_DE_BOARDS);
    expect(lanes(board)).toEqual([
      ["slice-1", "v0.2.0"],
      ["to-sort", "To sort"],
    ]);
    const stories = board.elements.filter((el) => el.type === "story");
    expect(stories.map((el) => laneOfStory(board, el))).toEqual(["to-sort", "to-sort"]);
  });

  test("slice-0, the default slice, is To sort: a story sent there, its name, its removal", () => {
    const named = replay([
      ...TYPES_DE_BOARDS,
      at(41200, { event: "ElementMoved", id: "S1", col: 1, lane: "slice-1" }),
      at(41201, { event: "ElementMoved", id: "S1", col: 1, lane: "slice-0" }),
      at(41202, { event: "SliceAdded", slice: "slice-2", label: "Vite", before: "slice-0" }),
      at(41203, { event: "SliceNamed", slice: "slice-0", label: "Livré" }),
    ]);
    expect(lanes(named)).toEqual([
      ["slice-1", "v0.2.0"],
      ["slice-2", "Vite"],
      ["to-sort", "Livré"],
    ]);
    expect(laneOfStory(named, { lane: "slice-0" })).toBe("to-sort");
    expect(laneOfStory(named, { lane: "" })).toBe("to-sort");
    const removed = replay([...TYPES_DE_BOARDS, at(41300, { event: "SliceRemoved", slice: "slice-0" })]);
    expect(lanesOf(removed)).toEqual(["slice-1"]);
  });

  test("a new lane on such a board takes a lane id, above To sort", () => {
    const t = table();
    for (const event of TYPES_DE_BOARDS) apply(t.ws, event);
    t.script('lane add "v0.3.0"', "agent", "types-de-boards");
    expect(lanesOf(t.board("types-de-boards"))).toEqual(["slice-1", "lane-1", "to-sort"]);
  });
});

describe("the lanes in a model file", () => {
  test("written and read back, the lanes keep their order and names, and each story its lane", () => {
    const t = table(MAP).script('lane add "Décembre"\nlane to-sort "Livré"\nmove S2 --lane lane-1');
    const model = JSON.parse(JSON.stringify(toModel(t.board())));
    expect(model.version).toBe(4);
    expect(model.slices).toBeUndefined();
    const back = copied(t.board());
    expect(lanes(back)).toEqual(lanes(t.board()));
    expect(
      back.elements.filter((el) => el.type === "story").map((el) => [el.id, laneOfStory(back, el)]),
    ).toEqual([
      ["S1", "to-sort"],
      ["S2", "lane-1"],
    ]);
  });

  test("a story map without To sort is read back without it", () => {
    const t = table(EMPTY).script('lane add "Décembre"\nlane add "Plus tard"\nlane rm to-sort');
    expect(lanesOf(copied(t.board()))).toEqual(["lane-1", "lane-2"]);
  });

  test("written with types-de-boards, every story stays in To sort, v0.2.0 empty", () => {
    const back = copied(replay(TYPES_DE_BOARDS));
    expect(lanes(back)).toEqual([
      ["slice-1", "v0.2.0"],
      ["to-sort", "To sort"],
    ]);
    expect(back.elements.filter((el) => el.type === "story").map((el) => laneOfStory(back, el))).toEqual([
      "to-sort",
      "to-sort",
    ]);
  });

  test("a file that says slices, version 2 or 3 before T404, gives lanes; slice-0 is To sort", () => {
    const base = JSON.parse(JSON.stringify(toModel(replay([TYPES_DE_BOARDS[0] as Recorded]))));
    const read = (model: Record<string, unknown>) => {
      const back = table();
      for (const command of fromModel({ ...base, ...model }, "copie")) back.do(command);
      return lanes(back.board("copie"));
    };
    expect(read({ version: 2, slices: [{ id: "slice-1", label: "v0.2.0" }] })).toEqual([
      ["slice-1", "v0.2.0"],
      ["to-sort", "To sort"],
    ]);
    expect(
      read({
        version: 3,
        slices: [
          { id: "slice-1", label: "v0.2.0" },
          { id: "slice-0", label: "Livré" },
        ],
      }),
    ).toEqual([
      ["slice-1", "v0.2.0"],
      ["to-sort", "Livré"],
    ]);
    expect(read({ version: 3, slices: [{ id: "slice-1", label: "v0.2.0" }] })).toEqual([
      ["slice-1", "v0.2.0"],
    ]);
  });
});
