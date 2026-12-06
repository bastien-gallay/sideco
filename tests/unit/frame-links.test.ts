/**
 * The links that cross a frame (T487, S456): drawn to the card inside, not to the frame. Coming in,
 * a link arrives through the frame's top and goes on to its card; going out, it leaves its card for
 * the frame's foot. Inside, it is routed as the links between the frame's cards are: down, or in a
 * lane right of them when a card is in the way. A link between the frame and its own card is drawn.
 */
import { describe, expect, test } from "bun:test";
import { pathPoints } from "../../src/domain/export/excalidraw.ts";
import type { Card, Connector, Scene } from "../../src/domain/layout/index.ts";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { FRAME_HEAD } from "../../src/domain/layout/scene.ts";
import { table } from "../support.ts";

const SHOP = `
board new "Boutique" --format c4-container --id boutique
add person "Client"
add system "Boutique en ligne"
add container "Site web" --from P1 --edge "visite"
add container "API" --from CT1 --edge "appelle"
add database "Commandes" --from CT2 --edge "lit et écrit"
add external "Stripe" --from CT2 --edge "encaisse via"
attach CT1 Y1
attach CT2 Y1
attach DB1 Y1
`;

const card = (scene: Scene, id: string): Card => {
  const found = scene.cards.find((c) => c.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
};
const link = (scene: Scene, src: string, dst: string): Connector => {
  const found = scene.connectors.find((c) => c.src === src && c.dst === dst);
  if (!found) throw new Error(`no link ${src} → ${dst}`);
  return found;
};
type Point = readonly [number, number];
const corners = (c: Connector): Point[] => pathPoints(c.d).map(([x, y]) => [x, y] as const);

/** The link arrives on top of the card, at its middle. */
function arrivesOn(c: Connector, k: Card): boolean {
  const [x, y] = corners(c).at(-1) ?? [0, 0];
  return Math.abs(x - (k.x + k.w / 2)) <= 1 && y < k.y && y > k.y - 10;
}

/** The link leaves the card from its foot, at its middle. */
function leaves(c: Connector, k: Card): boolean {
  const [x, y] = corners(c)[0] ?? [0, 0];
  return Math.abs(x - (k.x + k.w / 2)) <= 1 && Math.abs(y - (k.y + k.h)) <= 1;
}

/** Whether a segment of the path runs through a card other than its ends: a card is never crossed. */
function crosses(c: Connector, scene: Scene): string[] {
  const points = corners(c);
  const through = (k: Card, [ax, ay]: Point, [bx, by]: Point): boolean => {
    const [x0, x1, y0, y1] = [Math.min(ax, bx), Math.max(ax, bx), Math.min(ay, by), Math.max(ay, by)];
    return x1 > k.x && x0 < k.x + k.w && y1 > k.y && y0 < k.y + k.h;
  };
  return scene.cards
    .filter((k) => !k.frame && k.id !== c.src && k.id !== c.dst)
    .filter((k) => points.slice(1).some((p, i) => through(k, points[i] ?? p, p)))
    .map((k) => k.id);
}

describe("a link that crosses a frame", () => {
  test("from outside, it goes through the frame to the card inside", () => {
    const scene = layoutBoard(table(SHOP).board());
    const visit = link(scene, "P1", "CT1");
    expect(arrivesOn(visit, card(scene, "CT1"))).toBe(true);
    expect(leaves(visit, card(scene, "P1"))).toBe(true);
    expect(visit.label).toBe("visite");
  });

  test("to outside, it leaves its card inside and goes through the frame's foot", () => {
    const scene = layoutBoard(table(SHOP).board());
    const pay = link(scene, "CT2", "X1");
    expect(leaves(pay, card(scene, "CT2"))).toBe(true);
    expect(arrivesOn(pay, card(scene, "X1"))).toBe(true);
  });

  test("to a card deep in the frame, it goes round the cards in its way", () => {
    const scene = layoutBoard(table(`${SHOP}link P1 DB1 "consulte"`).board());
    const look = link(scene, "P1", "DB1");
    expect(arrivesOn(look, card(scene, "DB1"))).toBe(true);
    expect(crosses(look, scene)).toEqual([]);
    const frame = card(scene, "Y1");
    // Inside the frame, the lane it runs in is the frame's own.
    for (const [x, y] of corners(look))
      if (y > frame.y && y < frame.y + frame.h) expect(x).toBeLessThan(frame.x + frame.w);
  });

  test("between the frame and its own card, it is drawn, from the frame's head or to its foot", () => {
    const scene = layoutBoard(table(`${SHOP}link Y1 CT1 "héberge"\nlink DB1 Y1 "sauvegarde"`).board());
    const frame = card(scene, "Y1");
    const hosts = link(scene, "Y1", "CT1");
    expect(arrivesOn(hosts, card(scene, "CT1"))).toBe(true);
    expect(corners(hosts)[0]?.[1]).toBe(frame.y + FRAME_HEAD);
    expect(corners(hosts).every(([x]) => x === corners(hosts)[0]?.[0])).toBe(true);
    const saves = link(scene, "DB1", "Y1");
    expect(leaves(saves, card(scene, "DB1"))).toBe(true);
    expect(corners(saves).at(-1)?.[1]).toBeGreaterThan(card(scene, "DB1").y + card(scene, "DB1").h);
    expect(corners(saves).at(-1)?.[1]).toBeLessThanOrEqual(frame.y + frame.h);
    expect(corners(saves).every(([x]) => x === corners(saves)[0]?.[0])).toBe(true);
  });

  test("no link runs through a card, with more than six in the frame", () => {
    const more = Array.from(
      { length: 7 },
      (_, k) => `add container "Service ${k}" --from CT2\nattach CT${k + 3} Y1\nlink P1 CT${k + 3}`,
    );
    const scene = layoutBoard(table(`${SHOP}${more.join("\n")}\nlink P1 DB1`).board());
    for (const c of scene.connectors) expect([c.src, c.dst, crosses(c, scene)]).toEqual([c.src, c.dst, []]);
    for (const c of scene.connectors.filter((c) => c.src === "P1"))
      expect(arrivesOn(c, card(scene, c.dst))).toBe(true);
  });

  test("the frame still holds its cards, and the cards outside stay out of it", () => {
    const scene = layoutBoard(table(`${SHOP}link P1 DB1`).board());
    const frame = card(scene, "Y1");
    const inFrame = (k: Card) =>
      k.x >= frame.x && k.y >= frame.y && k.x + k.w <= frame.x + frame.w && k.y + k.h <= frame.y + frame.h;
    expect(["CT1", "CT2", "DB1"].map((id) => inFrame(card(scene, id)))).toEqual([true, true, true]);
    expect(["P1", "X1"].map((id) => inFrame(card(scene, id)))).toEqual([false, false]);
  });
});

describe("a link that climbs back across a frame (T489)", () => {
  // X2 is two layers under the frame: its link up is a loop, beside the cards.
  const UNDER = `${SHOP}add external "Banque" --from X1 --edge "règle"\n`;

  test("from a card under the frame, it goes on to the card inside, round the others", () => {
    const scene = layoutBoard(table(`${UNDER}link X2 DB1 "notifie"`).board());
    const notify = link(scene, "X2", "DB1");
    expect(arrivesOn(notify, card(scene, "DB1"))).toBe(true);
    expect(crosses(notify, scene)).toEqual([]);
    expect(notify.label).toBe("notifie");
  });

  test("the answer to a link out of the frame goes on to its card inside", () => {
    const scene = layoutBoard(table(`${SHOP}link X1 CT2 "confirme"`).board());
    const confirm = link(scene, "X1", "CT2");
    expect(arrivesOn(confirm, card(scene, "CT2"))).toBe(true);
    expect(crosses(confirm, scene)).toEqual([]);
  });

  test("to a card above the frame, it leaves its card inside, round the others", () => {
    // The frame is two layers under P1, through X2: the link up is a loop, beside the cards.
    const scene = layoutBoard(
      table(`${SHOP}add external "Portail" --from P1\nlink X2 CT1\nlink DB1 P1 "alerte"`).board(),
    );
    const alert = link(scene, "DB1", "P1");
    expect(leaves(alert, card(scene, "DB1"))).toBe(true);
    expect(crosses(alert, scene)).toEqual([]);
  });

  test("the answer to a link into the frame leaves its card inside", () => {
    const scene = layoutBoard(table(`${SHOP}link CT1 P1 "répond"`).board());
    const reply = link(scene, "CT1", "P1");
    expect(leaves(reply, card(scene, "CT1"))).toBe(true);
    expect(crosses(reply, scene)).toEqual([]);
  });
});
