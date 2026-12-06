/**
 * The gestures on a frame (T488, S456): a card let go in a frame that can hold it
 * is attached to it, let go out of its own frame detached, as a part of a story is
 * (T455); a frame let go carries its cards. On a Snap diagram a frame is the box
 * round its cards, wherever they were put.
 */
import { expect, test } from "bun:test";
import { carried, framedDrop } from "../../src/domain/frame-drop.ts";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { FRAME_HEAD, MARGIN } from "../../src/domain/layout/scene.ts";
import { table } from "../support.ts";

const SHOP = `
board new "Boutique" --format c4-container --id boutique
add person "Client"
add system "Boutique en ligne"
add container "API" --from P1 --edge "appelle"
add container "Site" --from P1
add database "Commandes" --from CT1
attach CT1 Y1
attach CT2 Y1
`;

const byHand = (script: string) => table(`${SHOP}\nplacing hand\n${script}`);
const cardOf = (t: ReturnType<typeof table>, id: string) => {
  const card = layoutBoard(t.board()).cards.find((c) => c.id === id);
  if (!card) throw new Error(`no ${id}`);
  return card;
};

test("by hand, a frame is the box round its cards, wherever they were put", () => {
  const t = byHand("place CT1 400 300\nplace CT2 700 500\nplace Y1 10 10");
  const [api, site, frame] = [cardOf(t, "CT1"), cardOf(t, "CT2"), cardOf(t, "Y1")];
  expect(frame.frame).toBe(true);
  expect(frame.x).toBe(400 - MARGIN);
  expect(frame.y).toBe(300 - FRAME_HEAD);
  expect(frame.x + frame.w).toBe(700 + site.w + MARGIN);
  expect(frame.y + frame.h).toBe(500 + site.h + MARGIN);
  expect(api.frame).toBeUndefined();
  // Drawn first, under its cards.
  expect(layoutBoard(t.board()).cards[0]?.id).toBe("Y1");
});

test("a card let go inside a frame that can hold it is placed and attached, in one gesture", () => {
  const t = byHand("place CT1 400 300\nplace CT2 700 500\nplace DB1 100 700");
  const commands = framedDrop(t.board(), layoutBoard(t.board()), "DB1", { x: 550, y: 400 });
  expect(commands).toEqual([
    { kind: "place", board: "boutique", cards: [{ id: "DB1", x: 550, y: 400 }] },
    { kind: "attach", board: "boutique", id: "DB1", parent: "Y1" },
  ]);
});

test("a card of a frame let go out of it is detached; moved within it, only placed", () => {
  const t = byHand("place CT1 400 300\nplace CT2 700 500");
  const scene = layoutBoard(t.board());
  // Detached first, where it stands, so that a frame it empties stays where it was seen (T493).
  expect(framedDrop(t.board(), scene, "CT2", { x: 1200, y: 900 })).toEqual([
    { kind: "detach", board: "boutique", id: "CT2" },
    { kind: "place", board: "boutique", cards: [{ id: "CT2", x: 1200, y: 900 }] },
  ]);
  expect(framedDrop(t.board(), scene, "CT2", { x: 600, y: 450 })).toEqual([
    { kind: "place", board: "boutique", cards: [{ id: "CT2", x: 600, y: 450 }] },
  ]);
});

test("a card a frame cannot hold is only placed, even let go inside it", () => {
  const t = byHand("place CT1 400 300\nplace CT2 700 500");
  expect(framedDrop(t.board(), layoutBoard(t.board()), "P1", { x: 550, y: 400 })).toEqual([
    { kind: "place", board: "boutique", cards: [{ id: "P1", x: 550, y: 400 }] },
  ]);
});

test("a frame let go carries its cards by as much", () => {
  const t = byHand("place CT1 400 300\nplace CT2 700 500");
  const frame = cardOf(t, "Y1");
  const commands = framedDrop(t.board(), layoutBoard(t.board()), "Y1", { x: frame.x + 100, y: frame.y - 50 });
  expect(commands).toEqual([
    {
      kind: "place",
      board: "boutique",
      cards: [
        { id: "Y1", x: frame.x + 100, y: frame.y - 50 },
        { id: "CT1", x: 500, y: 250 },
        { id: "CT2", x: 800, y: 450 },
      ],
    },
  ]);
  for (const command of commands) t.do(command, "human");
  expect(cardOf(t, "Y1").x).toBe(frame.x + 100);
});

test("laid out by its links, a diagram let go on goes by hand with its frame, the card dropped in it", () => {
  const t = table(SHOP);
  const scene = layoutBoard(t.board());
  const frame = scene.cards.find((c) => c.id === "Y1" && c.frame);
  if (!frame) throw new Error("no frame");
  const at = {
    x: frame.x + MARGIN,
    y: frame.y + frame.h - 10 - (scene.cards.find((c) => c.id === "DB1")?.h ?? 0),
  };
  const commands = framedDrop(t.board(), scene, "DB1", at);
  expect(commands.map((c) => c.kind)).toEqual(["place", "attach"]);
  for (const command of commands) t.do(command, "human");
  expect(t.board().byHand).toBe(true);
  expect(t.board().elements.find((e) => e.id === "DB1")?.parent).toBe("Y1");
  expect(cardOf(t, "Y1").frame).toBe(true);
});

test("the width the reader's diagram was laid out to goes with the place", () => {
  const t = table(SHOP);
  const [first] = framedDrop(t.board(), layoutBoard(t.board()), "P1", { x: 10, y: 10, span: 1200.4 });
  expect(first).toEqual({
    kind: "place",
    board: "boutique",
    cards: [{ id: "P1", x: 10, y: 10 }],
    span: 1200,
  });
});

test("a system with no card yet takes the first one let go on it", () => {
  const t = table(`board new "Vide" --format c4-container --id vide
add system "Boutique"
add container "API"
placing hand
place Y1 100 100
place CT1 600 100`);
  const scene = layoutBoard(t.board());
  const system = scene.cards.find((c) => c.id === "Y1");
  if (!system) throw new Error("no system");
  expect(system.frame).toBeUndefined();
  expect(framedDrop(t.board(), scene, "CT1", { x: 110, y: 110 })).toEqual([
    { kind: "place", board: "vide", cards: [{ id: "CT1", x: 110, y: 110 }] },
    { kind: "attach", board: "vide", id: "CT1", parent: "Y1" },
  ]);
});

test("by hand, a card added under one of a frame's lands out of the frame, not in it unasked (T491)", () => {
  const t = byHand("place CT1 400 300\nplace CT2 800 600\nplace DB1 100 100");
  t.script('add container "Cache" --from CT1');
  const frame = cardOf(t, "Y1");
  const added = cardOf(t, "CT3");
  const overlaps =
    added.x < frame.x + frame.w &&
    frame.x < added.x + added.w &&
    added.y < frame.y + frame.h &&
    frame.y < added.y + added.h;
  expect(overlaps).toBe(false);
  expect(t.board().elements.find((e) => e.id === "CT3")?.parent).toBeUndefined();
});

test("by hand, a card of a frame with no place yet is put in its own frame's reach, which grows round it", () => {
  const t = byHand("place CT1 400 300\nplace CT2 400 500");
  t.script('add container "Cache"\nattach CT3 Y1');
  const frame = cardOf(t, "Y1");
  const added = cardOf(t, "CT3");
  expect(added.x).toBeGreaterThanOrEqual(frame.x);
  expect(added.y + added.h).toBeLessThanOrEqual(frame.y + frame.h);
});

test("by hand, a card of a frame with no place grows it, and the next card with none keeps out of it grown", () => {
  const t = byHand("place CT1 400 300\nplace CT2 800 300");
  t.script('add container "Cache"\nattach CT3 Y1\nadd person "Ops"');
  const frame = cardOf(t, "Y1");
  const ops = cardOf(t, "P2");
  const overlaps =
    ops.x < frame.x + frame.w &&
    frame.x < ops.x + ops.w &&
    ops.y < frame.y + frame.h &&
    frame.y < ops.y + ops.h;
  expect(overlaps).toBe(false);
});

test("a frame taken in hand carries its cards where they are drawn; a card that is no frame, none (T492)", () => {
  const t = byHand("place CT1 400 300\nplace CT2 700 500");
  const scene = layoutBoard(t.board());
  expect(carried(t.board(), scene, "Y1")).toEqual([
    { id: "CT1", x: 400, y: 300 },
    { id: "CT2", x: 700, y: 500 },
  ]);
  expect(carried(t.board(), scene, "CT1")).toEqual([]);
  expect(carried(t.board(), scene, "P1")).toEqual([]);
});
