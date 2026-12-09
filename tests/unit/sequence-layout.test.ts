import { describe, expect, test } from "bun:test";
import type { Recorded } from "../../src/domain/events.ts";
import { toExcalidraw } from "../../src/domain/export/excalidraw.ts";
import type { Format } from "../../src/domain/formats.ts";
import { LABEL_CHAR_W } from "../../src/domain/layout/connector-labels.ts";
import { cardMaker } from "../../src/domain/layout/index.ts";
import type { Card } from "../../src/domain/layout/scene.ts";
import { layoutSequence } from "../../src/domain/layout/sequence.ts";
import { cardMarkup, connectorMarkup } from "../../src/domain/render/svg.ts";
import { findBoard, replay } from "../../src/domain/workspace.ts";

/** A sequence as T582 will give it: participants, messages drawn solid, returns dashed. */
const SEQ: Format = {
  id: "sequence-test",
  name: { en: "Sequence", fr: "Séquence" },
  purpose: { en: "Who calls whom?", fr: "Qui appelle qui ?" },
  guide: { what: "", how: [], ask: "" },
  layout: "sequence",
  lanes: [],
  types: [
    {
      id: "person",
      label: { en: "Person", fr: "Personne" },
      prefix: "P",
      fill: "#eee",
      ink: "#111",
      shape: "box",
      hint: { en: "", fr: "" },
    },
    {
      id: "system",
      label: { en: "System", fr: "Système" },
      prefix: "Y",
      fill: "#eee",
      ink: "#111",
      shape: "box",
      hint: { en: "", fr: "" },
    },
    {
      id: "message",
      label: { en: "Message", fr: "Message" },
      prefix: "M",
      fill: "#fff",
      ink: "#111",
      shape: "box",
      hint: { en: "", fr: "" },
      arrow: "solid",
    },
    {
      id: "return",
      label: { en: "Return", fr: "Retour" },
      prefix: "MR",
      fill: "#fff",
      ink: "#111",
      shape: "box",
      hint: { en: "", fr: "" },
      arrow: "dashed",
    },
  ],
};

let seq = 0;
const at = (e: object): Recorded =>
  ({ ...e, board: "s", seq: ++seq, at: "2026-12-08T00:00:00Z", actor: "agent" }) as unknown as Recorded;

/** Ada, the bank and the base; then each message: [id, type, label, from, to]. */
function sequence(messages: [string, string, string, string, string][]) {
  const events: Recorded[] = [
    at({ event: "BoardCreated", title: "S", format: SEQ.id }),
    ...[
      ["P1", "person", "Ada"],
      ["Y1", "system", "Bank"],
      ["Y2", "system", "Base"],
    ].map(([id, type, label]) => at({ event: "ElementAdded", id, type, label, col: 1, lane: "" })),
  ];
  for (const [id, type, label, from, to] of messages)
    events.push(
      at({ event: "ElementAdded", id, type, label, col: 1, lane: "" }),
      at({ event: "EdgeAdded", src: from, dst: id }),
      at({ event: "EdgeAdded", src: id, dst: to }),
    );
  const board = findBoard(replay(events), "s");
  if (!board) throw new Error("no board");
  return layoutSequence(board, SEQ, cardMaker(board, SEQ, "en"));
}
/** The messages' cards, each drawn as its arrow, in its row. */
const arrows = (scene: ReturnType<typeof sequence>) => scene.cards.filter((c) => c.arrow !== undefined);
/** Where a point of a card's arrow lies on the board: the card's frame moved by its place. */
const onBoard = (c: Card | undefined, x: number, y: number) => [(c?.x ?? 0) + x, (c?.y ?? 0) + y];
const people = (scene: ReturnType<typeof sequence>) => scene.cards.filter((c) => c.arrow === undefined);

describe("a sequence laid out (T583, T585)", () => {
  test("each participant heads a column with its lifeline; each message is a card drawn as its arrow, row by row", () => {
    const scene = sequence([
      ["M1", "message", "log in", "P1", "Y1"],
      ["M2", "message", "check", "Y1", "Y2"],
      ["MR1", "return", "ok", "Y2", "Y1"],
    ]);
    expect(scene.cards.map((c) => c.id)).toEqual(["P1", "Y1", "Y2", "M1", "M2", "MR1"]);
    const [p, y1, y2] = people(scene).map((c) => c.x + c.w / 2);
    expect(scene.connectors).toHaveLength(3);
    expect(scene.connectors.every((l) => l.dashed && l.undirected)).toBe(true);
    const [login, check, ok] = arrows(scene);
    const [startX, startY] =
      /^M (\d+) (\d+)/
        .exec(login?.arrow?.d ?? "")
        ?.slice(1)
        .map(Number) ?? [];
    expect(onBoard(login, startX ?? 0, 0)[0]).toBe(p ?? -1);
    expect(login?.arrow?.d).toBe(`M 0 ${startY} L ${(y1 ?? 0) - (p ?? 0)} ${startY}`);
    expect(check?.y).toBeGreaterThan(login?.y ?? 0);
    expect(ok?.arrow?.dashed).toBe(true);
    // A return goes right to left: from Y2's line back to Y1's.
    expect(onBoard(ok, Number(/^M (\d+)/.exec(ok?.arrow?.d ?? "")?.[1]), 0)[0]).toBe(y2 ?? -1);
    expect(login?.arrow?.dashed).toBeUndefined();
  });

  test("a message's name stays between its two lifelines, cut to the arrow, never across the next one", () => {
    const long = "submit e-mail, password and the one-time code sent by text, then wait for the answer";
    const scene = sequence([["M1", "message", long, "P1", "Y1"]]);
    const [p, y1] = people(scene).map((c) => c.x + c.w / 2);
    const [card] = arrows(scene);
    const a = card?.arrow;
    expect(onBoard(card, a?.nameX ?? 0, 0)[0]).toBeGreaterThan(p ?? 0);
    expect(onBoard(card, (a?.nameX ?? 0) + (a?.nameWidth ?? 0), 0)[0]).toBeLessThan(y1 ?? 0);
    const markup = card ? cardMarkup(card) : "";
    for (const line of markup.matchAll(/<tspan[^>]*>([^<]*)</g))
      expect((line[1] ?? "").length * LABEL_CHAR_W).toBeLessThanOrEqual(a?.nameWidth ?? 0);
    expect(markup).toContain(`<title>${long}</title>`);
  });

  test("a name is written on a ground of its own: the lifeline it crosses does not strike it through", () => {
    const [card] = arrows(sequence([["M1", "message", "load profile", "P1", "Y2"]]));
    expect(card ? cardMarkup(card) : "").toMatch(
      /<rect class="conn-label-ground"[^>]*>.*<text class="conn-label"/,
    );
  });

  test("a message to oneself loops back to its own lifeline, its name beside the loop", () => {
    const scene = sequence([["M1", "message", "retry", "Y1", "Y1"]]);
    const y1 = people(scene)[1];
    const [loop] = arrows(scene);
    expect(loop?.x).toBe((y1?.x ?? 0) + (y1?.w ?? 0) / 2);
    expect(loop?.arrow?.d).toMatch(/^M 0 \d+ H \d+ V \d+ H 0$/);
    expect(loop?.arrow?.nameX).toBeGreaterThan(0);
  });

  test("a two-line name under a loop clears the loop; a loop on the last line keeps its name in the scene", () => {
    const scene = sequence([
      ["M1", "message", "retry once more, slowly and quietly", "Y2", "Y2"],
      ["M2", "message", "check credentials and the one-time code sent", "Y2", "Y1"],
    ]);
    const [loop, next] = arrows(scene);
    const d = loop?.arrow?.d ?? "";
    const loopFoot = (loop?.y ?? 0) + Number(/V (\d+)/.exec(d)?.[1]);
    const markup = next ? cardMarkup(next) : "";
    const groundTop = (next?.y ?? 0) + Number(/conn-label-ground" x="[\d.]+" y="([\d.]+)"/.exec(markup)?.[1]);
    expect(markup.match(/<tspan/g)).toHaveLength(2);
    expect(groundTop).toBeGreaterThan(loopFoot);
    expect((loop?.x ?? 0) + (loop?.w ?? 0)).toBeLessThanOrEqual(scene.width);
  });

  test("its ends are the participants it is linked from and to, whatever else it is linked to", () => {
    const scene = sequence([
      // M0's link to M1 comes first among M1's links in: it is not M1's sender.
      ["M0", "message", "ping", "P1", "M1"],
      ["M1", "message", "ask", "P1", "Y1"],
    ]);
    expect(arrows(scene).map((a) => a.label)).toEqual(["ask"]);
  });

  test("the lifelines are the scene's only links, under every card; they and the returns are dashed", () => {
    const scene = sequence([["MR1", "return", "ok", "Y1", "P1"]]);
    expect(scene.connectors.map((c) => [c.src, c.dst])).toEqual([
      ["P1", "P1"],
      ["Y1", "Y1"],
      ["Y2", "Y2"],
    ]);
    for (const c of scene.connectors) expect(connectorMarkup(c)).toContain('stroke-dasharray="6 4"');
    const [ok] = arrows(scene);
    expect(ok ? cardMarkup(ok) : "").toContain('stroke-dasharray="6 4"');
  });

  test("a message with an end missing is not drawn, and keeps no row", () => {
    const scene = sequence([
      ["M1", "message", "lost", "P1", "Q9"],
      ["M2", "message", "found", "P1", "Y1"],
    ]);
    expect(arrows(scene).map((a) => a.label)).toEqual(["found"]);
  });

  test("a message is drawn as its arrow, not as a sticky: no box, no id strip; its notes are counted", () => {
    const [card] = arrows(sequence([["M1", "message", "log in", "P1", "Y1"]]));
    const markup = card ? cardMarkup({ ...card, notes: 2 }) : "";
    expect(markup).toContain('class="card-arrow"');
    expect(markup).not.toContain('class="card-id"');
    expect(markup).toContain('class="card-notes"');
  });
});

test("in Excalidraw, a message is the arrow it draws, its name with it, and not a box (T585)", () => {
  const scene = sequence([["M1", "message", "log in", "P1", "Y1"]]);
  const elements: { id: string; type: string; text?: string }[] = JSON.parse(toExcalidraw(scene)).elements;
  expect(elements.some((e) => e.type === "rectangle" && e.id.startsWith("M1"))).toBe(false);
  const arrow = elements.find((e) => e.type === "arrow" && e.id === "P1->Y1") as
    | { startBinding?: { elementId: string }; endBinding?: { elementId: string } }
    | undefined;
  // Bound to its sender and its receiver, as Excalidraw moves an arrow with the boxes it joins.
  expect([arrow?.startBinding?.elementId, arrow?.endBinding?.elementId]).toEqual(["P1", "Y1"]);
  expect(elements.some((e) => e.type === "text" && e.text === "log in")).toBe(true);
});
