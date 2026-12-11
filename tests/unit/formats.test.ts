import { describe, expect, test } from "bun:test";
import { FORMATS, findFormat, NOTE_PREFIX, typeOfId } from "../../src/domain/formats.ts";
import { contrast } from "../contrast.ts";

describe.each(FORMATS.map((f) => [f.id, f] as const))("format %s", (_id, format) => {
  test("prefixes are one or two capitals, unique, and none starts with N, the notes' (T412)", () => {
    const prefixes = format.types.map((t) => t.prefix);
    expect(new Set(prefixes).size).toBe(prefixes.length);
    for (const prefix of prefixes) {
      expect(prefix).toMatch(/^[A-Z]{1,2}$/);
      expect(prefix.startsWith(NOTE_PREFIX)).toBe(false);
    }
  });

  test("type ids are unique and every type explains itself", () => {
    expect(new Set(format.types.map((t) => t.id)).size).toBe(format.types.length);
    for (const type of format.types) {
      expect(type.fill).toMatch(/^#[0-9A-F]{6}$/);
      expect(type.ink).toMatch(/^#[0-9A-F]{6}$/);
    }
  });

  test("column layouts have at least two lanes; a story map one, To sort, for its stories (T404); the others none", () => {
    if (format.layout === "columns") expect(format.lanes.length).toBeGreaterThanOrEqual(2);
    else if (format.sliced) expect(format.lanes.map((lane) => lane.id)).toEqual(["to-sort"]);
    else expect(format.lanes).toEqual([]);
  });

  test("label text is readable on its fill (WCAG AA, 4.5:1)", () => {
    for (const type of format.types) expect(contrast(type.fill, type.ink)).toBeGreaterThanOrEqual(4.5);
  });
});

test("format ids are unique and found by id", () => {
  expect(new Set(FORMATS.map((f) => f.id)).size).toBe(FORMATS.length);
  expect(findFormat("kanban")?.name.en).toBe("Kanban");
  expect(findFormat("nope")).toBeUndefined();
});

test("a card put on a link from the page is of a kind its format has, on a diagram only, offered in both languages (T693)", () => {
  const offered = FORMATS.filter((f) => f.insert).map((f) => [f.id, f.insert?.type]);
  expect(offered).toEqual([
    ["flow", "action"],
    ["c4-context", "system"],
    ["c4-container", "container"],
    ["class-diagram", "class"],
  ]);
  for (const f of FORMATS.filter((f) => f.insert)) {
    expect(f.layout).toBe("graph");
    expect(f.types.map((t) => t.id)).toContain(f.insert?.type ?? "");
    expect(f.insert?.label.en && f.insert.label.fr).toBeTruthy();
  }
});

describe("impact / effort", () => {
  const format = findFormat("impact-effort");

  test("sorts one kind of card into four lanes, from what to do first to what to leave", () => {
    expect(format?.layout).toBe("columns");
    expect(format?.lanes.map((l) => l.id)).toEqual(["quick", "bet", "fill", "avoid"]);
    expect(format?.types.map((t) => [t.id, t.prefix])).toEqual([["item", "I"]]);
  });

  test("each lane says the impact and the effort it stands for: the four are a 2 × 2 unfolded", () => {
    expect(format?.lanes.map((l) => l.hint?.en)).toEqual([
      "High impact · low effort",
      "High impact · high effort",
      "Low impact · low effort",
      "Low impact · high effort",
    ]);
  });
});

test("an element id names its type through its prefix", () => {
  const storming = findFormat("event-storming");
  if (!storming) throw new Error("event-storming is missing");
  expect(typeOfId(storming, "E12")?.id).toBe("event");
  expect(typeOfId(storming, "Z1")).toBeUndefined();
});

/** One letter per concept in the whole project (T206): a card's letter says what it is, on any board. */
const LETTERS: Record<string, Record<string, string>> = {
  "event-storming": {
    actor: "P",
    command: "C",
    aggregate: "G",
    event: "E",
    policy: "R",
    readmodel: "V",
    system: "X",
    hotspot: "H",
  },
  "c4-context": { person: "P", system: "Y", external: "X" },
  "c4-container": { person: "P", container: "CT", database: "DB", system: "Y", external: "X" },
  "class-diagram": { class: "CL" },
  flow: { action: "F", decision: "D", outcome: "O" },
  retro: { point: "Q", action: "T" },
  "story-map": { activity: "A", step: "J", story: "S" },
  kanban: { story: "S", task: "T", blocker: "B" },
  "impact-effort": { item: "I" },
  sequence: {
    person: "P",
    system: "Y",
    container: "CT",
    database: "DB",
    external: "X",
    message: "M",
    return: "RT",
  },
};

test("each format takes the letters of the project map", () => {
  const letters = Object.fromEntries(
    FORMATS.map((f) => [f.id, Object.fromEntries(f.types.map((t) => [t.id, t.prefix]))]),
  );
  expect(letters).toEqual(LETTERS);
});

/**
 * The letters' rule (S472, D43, O2): a workshop reuses the kinds that exist first; a single letter only for a kind
 * cited often and handled in number; any other kind two letters, three for the rarest once two no longer suffice
 * (D47: src/domain/ids.ts takes two until then); a letter given up is never given again. The single letters still
 * free are listed here, so that taking one is a decision this test makes visible.
 */
const FREE_LETTERS = ["L", "U", "W", "Z"];

/** Letters given up then given to another kind before the rule (D43): an old card may still wear them. */
const GIVEN_AGAIN_BEFORE_THE_RULE = ["A", "G", "P", "R", "S", "T", "X"];

test("the single letters still free are the four the rule left, M taken by the sequence's message, N kept for the notes (S472, T582)", () => {
  const taken = new Set(FORMATS.flatMap((f) => f.types.map((t) => t.prefix)).filter((p) => p.length === 1));
  const free = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].filter(
    (letter) => !taken.has(letter) && letter !== NOTE_PREFIX && !retired().has(letter),
  );
  expect(free).toEqual(FREE_LETTERS);
});

test("a letter a kind gave up is never given to another kind, but those given before the rule (S472)", () => {
  const current = new Map(FORMATS.flatMap((f) => f.types.map((t) => [t.prefix, t.id] as const)));
  const givenAgain = [...retired()].filter((letter) => current.has(letter)).sort();
  expect(givenAgain).toEqual(GIVEN_AGAIN_BEFORE_THE_RULE);
});

test("a letter shared by kinds of different names is one concept, and only these share one (S472, D51)", () => {
  const names = new Map<string, Set<string>>();
  for (const type of FORMATS.flatMap((f) => f.types)) {
    names.set(type.prefix, (names.get(type.prefix) ?? new Set()).add(type.id));
  }
  const shared = [...names]
    .filter(([, ids]) => ids.size > 1)
    .map(([letter, ids]) => [letter, [...ids].sort()]);
  // A card crosses workshops by its letter: a new name under a taken letter retypes cards there, so it is a decision.
  expect(shared.sort()).toEqual([
    ["P", ["actor", "person"]],
    ["T", ["action", "task"]],
    ["X", ["external", "system"]],
  ]);
});

/** Every letter a kind minted before and gave up since. */
function retired(): Set<string> {
  return new Set(FORMATS.flatMap((f) => f.types.flatMap((t) => t.formerPrefixes ?? [])));
}

test("a kind keeps the letters it minted before, never one another kind of its format holds", () => {
  for (const format of FORMATS) {
    const current = new Set(format.types.map((t) => t.prefix));
    for (const type of format.types) {
      expect(type.formerPrefixes?.includes(type.prefix) ?? false).toBe(false);
    }
    expect(current.size).toBe(format.types.length);
  }
  const storming = findFormat("event-storming");
  expect(storming?.types.find((t) => t.id === "actor")?.formerPrefixes).toEqual(["X"]);
  expect(findFormat("flow")?.types.find((t) => t.id === "action")?.formerPrefixes).toEqual(["S"]);
  expect(findFormat("retro")?.types.find((t) => t.id === "point")?.formerPrefixes).toEqual(["K", "P"]);
});
