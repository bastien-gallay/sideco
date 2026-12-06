/**
 * A frame emptied on a Snap diagram (T493, S456): while it holds cards it is the box round them and has no
 * place of its own (T488). Emptied, it stays where it was last drawn, not at a place it had long before:
 * each gesture that changes its cards first pins it where it is drawn.
 */
import { expect, test } from "bun:test";
import { framedDrop } from "../../src/domain/frame-drop.ts";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { FRAME_HEAD, MARGIN } from "../../src/domain/layout/scene.ts";
import { table } from "../support.ts";

const SHOP = `
board new "Boutique" --format c4-container --id boutique
add person "Client"
add system "Boutique en ligne"
add container "API" --from P1 --edge "appelle"
add container "Site" --from P1
attach CT1 Y1
attach CT2 Y1
placing hand
place Y1 10 10
place CT1 400 300
place CT2 700 500
`;

const at = (t: ReturnType<typeof table>, id: string) => {
  const card = layoutBoard(t.board()).cards.find((c) => c.id === id);
  if (!card) throw new Error(`no ${id}`);
  return { x: card.x, y: card.y, frame: card.frame === true };
};

/** Round CT2 alone, at 700 500: where the frame is drawn before its last card leaves. */
const LAST = { x: 700 - MARGIN, y: 500 - FRAME_HEAD };

test("a frame whose cards are let go out of it stays where it was drawn last", () => {
  // As framedDrop sends them: detached where it stands, then placed.
  const t = table(`${SHOP}detach CT1\nplace CT1 1200 900\ndetach CT2\nplace CT2 1200 1200`);
  expect(at(t, "Y1")).toEqual({ ...LAST, frame: false });
});

test("a frame whose cards are detached where they stand stays where it was drawn last", () => {
  const t = table(`${SHOP}detach CT1\ndetach CT2`);
  expect(at(t, "Y1")).toEqual({ ...LAST, frame: false });
});

test("a frame whose cards are removed stays where it was drawn last", () => {
  const t = table(`${SHOP}rm CT1\nrm CT2`);
  expect(at(t, "Y1")).toEqual({ ...LAST, frame: false });
});

test("a frame whose last card goes into another frame stays where it was drawn last", () => {
  const t = table(`${SHOP}add system "Autre"\nplace Y2 1200 100\ndetach CT1\nattach CT2 Y2`);
  expect(at(t, "Y1")).toEqual({ ...LAST, frame: false });
});

test("a frame keeps no place of its own while it holds cards: no event when nothing of it changes", () => {
  const t = table(SHOP);
  const seq = t.seq;
  t.script("place P1 40 40");
  expect(t.seq).toBe(seq + 1);
});

test("the first card let go out of a frame, on a diagram not yet by hand: the frame stays where it was seen", () => {
  const t = table(`${SHOP.split("placing hand")[0]}detach CT1`);
  const seen = layoutBoard(t.board());
  const frame = seen.cards.find((c) => c.id === "Y1");
  const site = seen.cards.find((c) => c.id === "CT2");
  for (const command of framedDrop(t.board(), seen, "CT2", { x: 1500, y: 1500 })) t.do(command);
  expect(t.board().byHand).toBe(true);
  // Pinned as seen, then drawn by hand round no card: where its box stood round CT2.
  expect(at(t, "Y1").frame).toBe(false);
  expect(Math.abs(at(t, "Y1").x - ((site?.x ?? 0) - MARGIN))).toBeLessThanOrEqual(1);
  expect(Math.abs(at(t, "Y1").y - ((site?.y ?? 0) - FRAME_HEAD))).toBeLessThanOrEqual(1);
  expect(frame?.frame).toBe(true);
  // The other cards stay where they were seen.
  const client = seen.cards.find((c) => c.id === "P1");
  expect([at(t, "P1").x, at(t, "P1").y]).toEqual([client?.x ?? -1, client?.y ?? -1]);
});

test("the last card of a frame let go in another frame: the frame it leaves stays where it was seen", () => {
  const t = table(
    `${SHOP}add system "Autre"\nplace Y2 1200 100\nadd container "Paiement"\nattach CT3 Y2\nplace CT3 1300 200\ndetach CT1`,
  );
  const seen = layoutBoard(t.board());
  const commands = framedDrop(t.board(), seen, "CT2", { x: 1320, y: 180 });
  expect(commands.map((c) => c.kind)).toEqual(["attach", "place"]);
  for (const command of commands) t.do(command);
  expect(at(t, "Y1")).toEqual({ ...LAST, frame: false });
  expect(t.board().elements.find((e) => e.id === "CT2")?.parent).toBe("Y2");
});
