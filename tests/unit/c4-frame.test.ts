/**
 * A frame on a C4 container diagram (T485, S456): a system holds the containers and the databases
 * attached to it (their parent, #T455). It is laid out from them: their own layout first, then the
 * frame stands in the diagram as one node of that size. A link from outside to a card inside is
 * drawn to the frame, each with its own name. One level only.
 */
import { describe, expect, test } from "bun:test";
import { pathPoints, toExcalidraw } from "../../src/domain/export/excalidraw.ts";
import { kinOf } from "../../src/domain/kin.ts";
import type { Card, Scene } from "../../src/domain/layout/index.ts";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { sceneToSvg } from "../../src/domain/render/svg.ts";
import { table } from "../support.ts";

const SHOP = `
board new "Boutique" --format c4-container --id boutique
add person "Client"
add system "Boutique en ligne"
add container "Site web" --from P1 --edge "visite"
add container "API" --from CT1 --edge "appelle"
add database "Commandes" --from CT2 --edge "lit et écrit"
add external "Stripe" --from CT2 --edge "encaisse via"
`;
const FRAMED = `${SHOP}attach CT1 Y1\nattach CT2 Y1\nattach DB1 Y1\n`;

const card = (scene: Scene, id: string): Card => {
  const found = scene.cards.find((c) => c.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
};
const within = (inner: Card, outer: Card): boolean =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.w <= outer.x + outer.w &&
  inner.y + inner.h <= outer.y + outer.h;
const apart = (a: Card, b: Card): boolean =>
  a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
/** The last point of a path: where the arrow arrives. */
const end = (d: string): readonly number[] => pathPoints(d).at(-1) ?? [0, 0];

describe("the rule: a system holds its containers and databases", () => {
  test("a container and a database are attached to a system; a person and a system are not", () => {
    const t = table(FRAMED);
    expect(
      t
        .board()
        .elements.filter((e) => e.parent === "Y1")
        .map((e) => e.id),
    ).toEqual(["CT1", "CT2", "DB1"]);
    expect(() => t.script("attach P1 Y1")).toThrow("cannot be attached to");
    expect(() => t.script('add system "Autre"\nattach Y2 Y1')).toThrow("cannot be attached to");
  });

  test("a frame is no story: it counts no parts done, and a card inside names no parent beside its id", () => {
    const t = table(FRAMED);
    expect(kinOf(t.board(), "Y1").children).toEqual([]);
    expect(kinOf(t.board(), "CT1").parent).toBeUndefined();
  });

  test("a system context has no frames: one level, on the container diagram", () => {
    const t = table(`board new "Contexte" --format c4-context\nadd system "A"\nadd system "B"`);
    expect(() => t.script("attach Y2 Y1")).toThrow("cannot be attached to");
  });
});

describe("the frame's layout", () => {
  test("a board with no card attached is drawn as before: no frame", () => {
    const scene = layoutBoard(table(SHOP).board());
    expect(scene.cards.some((c) => c.frame)).toBe(false);
  });

  test("the system goes round its cards, drawn before them, and every other card stays outside", () => {
    const scene = layoutBoard(table(FRAMED).board());
    const frame = card(scene, "Y1");
    expect(frame.frame).toBe(true);
    expect(scene.cards[0]?.id).toBe("Y1");
    for (const id of ["CT1", "CT2", "DB1"]) expect(within(card(scene, id), frame)).toBe(true);
    for (const id of ["P1", "X1"]) expect(apart(card(scene, id), frame)).toBe(true);
  });

  test("a link from outside to a card inside arrives on the frame, under its own ends and its own name", () => {
    const scene = layoutBoard(table(FRAMED).board());
    const frame = card(scene, "Y1");
    const visit = scene.connectors.find((c) => c.src === "P1" && c.dst === "CT1");
    expect(visit?.label).toBe("visite");
    const [x, y] = end(visit?.d ?? "");
    expect(x).toBeGreaterThanOrEqual(frame.x);
    expect(x).toBeLessThanOrEqual(frame.x + frame.w);
    expect(y).toBeLessThan(frame.y);
    expect(y).toBeGreaterThan(frame.y - 10);
  });

  test("two links folded on the same ends keep a name each", () => {
    const t = table(`${FRAMED}link P1 DB1 "consulte"`);
    const scene = layoutBoard(t.board());
    const names = scene.connectors.filter((c) => c.src === "P1").map((c) => c.label);
    expect(names.sort()).toEqual(["consulte", "visite"]);
    expect(scene.connectors.every((c) => !c.unwritten)).toBe(true);
  });

  test("the names of the links inside are written in the frame", () => {
    const scene = layoutBoard(table(FRAMED).board());
    const inside = scene.connectors.find((c) => c.src === "CT1" && c.dst === "CT2");
    expect(inside?.unwritten).toBeUndefined();
    expect(inside?.labelY).toBeGreaterThan(card(scene, "Y1").y);
  });

  test("more than six cards in a frame: each inside, none over another", () => {
    const more = Array.from(
      { length: 7 },
      (_, k) => `add container "Service ${k}" --from CT2\nattach CT${k + 3} Y1`,
    );
    const scene = layoutBoard(table(`${FRAMED}${more.join("\n")}`).board());
    const frame = card(scene, "Y1");
    const inside = scene.cards.filter((c) => c.id !== "Y1" && !["P1", "X1"].includes(c.id));
    expect(inside.length).toBe(10);
    for (const c of inside) expect(within(c, frame)).toBe(true);
    for (const [k, a] of inside.entries())
      for (const b of inside.slice(k + 1)) expect(apart(a, b)).toBe(true);
  });
});

describe("the frame's drawing", () => {
  test("drawn as a frame, open inside: its name and kind at its head, the links seen through it", () => {
    const scene = layoutBoard(table(FRAMED).board());
    const svg = sceneToSvg(scene, "Boutique");
    expect(svg).toContain('class="card-frame"');
    expect(svg).toContain("Boutique en ligne");
    expect(svg).toMatch(/class="card-frame"[^>]*fill="none"/);
  });
});

test("in Excalidraw, the frame is open and dashed, its name at its head, its cards over it", () => {
  const file = JSON.parse(toExcalidraw(layoutBoard(table(FRAMED).board())));
  const frame = file.elements.find((e: { id: string }) => e.id === "Y1");
  const name = file.elements.find((e: { id: string }) => e.id === "Y1-text");
  expect([frame.backgroundColor, frame.strokeStyle]).toEqual(["transparent", "dashed"]);
  expect(name.y).toBe(frame.y + 8);
  const ids = file.elements.map((e: { id: string }) => e.id);
  expect(ids.indexOf("Y1")).toBeLessThan(ids.indexOf("CT1"));
});
