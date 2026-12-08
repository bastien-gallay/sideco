import { describe, expect, test } from "bun:test";
import type { Recorded } from "../../src/domain/events.ts";
import type { Format } from "../../src/domain/formats.ts";
import { LABEL_CHAR_W } from "../../src/domain/layout/connector-labels.ts";
import { cardMaker } from "../../src/domain/layout/index.ts";
import { layoutSequence } from "../../src/domain/layout/sequence.ts";
import { connectorMarkup } from "../../src/domain/render/svg.ts";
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
const arrows = (scene: ReturnType<typeof sequence>) => scene.connectors.filter((c) => c.label !== undefined);

describe("a sequence laid out (T583)", () => {
  test("each participant heads a column with its lifeline; messages are cards drawn as arrows, row by row", () => {
    const scene = sequence([
      ["M1", "message", "log in", "P1", "Y1"],
      ["M2", "message", "check", "Y1", "Y2"],
      ["MR1", "return", "ok", "Y2", "Y1"],
    ]);
    expect(scene.cards.map((c) => c.id)).toEqual(["P1", "Y1", "Y2"]);
    const [p, y1, y2] = scene.cards.map((c) => c.x + c.w / 2);
    const lifelines = scene.connectors.filter((c) => c.label === undefined);
    expect(lifelines).toHaveLength(3);
    expect(lifelines.every((l) => l.dashed && l.undirected)).toBe(true);
    const [login, check, ok] = arrows(scene);
    expect([login?.src, login?.dst, login?.message]).toEqual(["P1", "Y1", "M1"]);
    expect(login?.d).toBe(`M ${p} ${(login?.labelY ?? 0) + 6} L ${y1} ${(login?.labelY ?? 0) + 6}`);
    expect(check?.labelY).toBeGreaterThan(login?.labelY ?? 0);
    expect(ok?.dashed).toBe(true);
    expect(ok?.d.startsWith(`M ${y2} `)).toBe(true);
    expect(login?.dashed).toBeUndefined();
  });

  test("a message's name stays between its two lifelines, cut to the arrow, never across the next one", () => {
    const long = "submit e-mail, password and the one-time code sent by text, then wait for the answer";
    const scene = sequence([["M1", "message", long, "P1", "Y1"]]);
    const [p, y1] = scene.cards.map((c) => c.x + c.w / 2);
    const [arrow] = arrows(scene);
    expect(arrow?.labelX).toBeGreaterThan(p ?? 0);
    expect((arrow?.labelX ?? 0) + (arrow?.labelWidth ?? 0)).toBeLessThan(y1 ?? 0);
    const markup = connectorMarkup(arrow ?? { src: "", dst: "", d: "", labelX: 0, labelY: 0 });
    for (const line of markup.matchAll(/<tspan[^>]*>([^<]*)</g))
      expect((line[1] ?? "").length * LABEL_CHAR_W).toBeLessThanOrEqual(arrow?.labelWidth ?? 0);
    expect(markup).toContain(`<title>${long}</title>`);
  });

  test("a name is written on a ground of its own: the lifeline it crosses does not strike it through", () => {
    const [arrow] = arrows(sequence([["M1", "message", "load profile", "P1", "Y2"]]));
    const markup = connectorMarkup(arrow ?? { src: "", dst: "", d: "", labelX: 0, labelY: 0 });
    expect(markup).toMatch(/<rect class="conn-label-ground"[^>]*>.*<text class="conn-label"/);
  });

  test("a message to oneself loops back to its own lifeline, its name beside the loop", () => {
    const scene = sequence([["M1", "message", "retry", "Y1", "Y1"]]);
    const y1 = (scene.cards[1]?.x ?? 0) + (scene.cards[1]?.w ?? 0) / 2;
    const [loop] = arrows(scene);
    expect(loop?.d).toMatch(new RegExp(`^M ${y1} \\d+ h \\d+ v \\d+ h -\\d+$`));
    expect(loop?.labelX).toBeGreaterThan(y1);
  });

  test("a message with an end missing is not drawn, and keeps no row", () => {
    const scene = sequence([
      ["M1", "message", "lost", "P1", "Q9"],
      ["M2", "message", "found", "P1", "Y1"],
    ]);
    expect(arrows(scene).map((a) => a.label)).toEqual(["found"]);
  });
});
