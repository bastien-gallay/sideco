/**
 * C4's own shapes (S449, T445, decided in N354): at levels 1 and 2 a person
 * is a silhouette, a database a cylinder, an external system grey. One look,
 * no option; the other kinds keep their box, and Mermaid's C4 is left as it was.
 */
import { describe, expect, test } from "bun:test";
import { exportBoard } from "../../src/domain/export/index.ts";
import { findFormat } from "../../src/domain/formats.ts";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import type { Card } from "../../src/domain/layout/scene.ts";
import { cardMarkup, SVG_STYLE } from "../../src/domain/render/svg.ts";
import { table } from "../support.ts";

const CONTEXT = `
board new "Boutique" --format c4-context --id boutique
add person "Client"
add system "Boutique" --from P1 --edge "passe commande"
add external "Stripe" --from Y1 --edge "encaisse via"
`;

const CONTAINERS = `
board new "Boutique" --format c4-container --id boutique
add person "Client"
add container "API" --from P1 --edge "appelle"
add database "Commandes" --from CT1 --edge "lit et écrit"
add external "Stripe" --from CT1 --edge "encaisse via"
`;

const cardOf = (script: string, id: string): Card => {
  const found = layoutBoard(table(script).board()).cards.find((c) => c.id === id);
  if (!found) throw new Error(`no card ${id}`);
  return found;
};

/** The element that draws the card's outline. */
const shapeOf = (svg: string): string =>
  /<(?:rect|path|polygon) class="card-shape[^>]*>/.exec(svg)?.[0] ?? "";
const yOf = (svg: string, cls: string): number =>
  Number(new RegExp(`class="${cls}[^"]*"[^>]*><tspan x="[^"]+" y="([\\d.]+)"`).exec(svg)?.[1]);
/** Where the strip of the id is moved down to, 0 when it is not. */
const stripDrop = (svg: string): number =>
  Number(/<g class="card-strip" transform="translate\(0 ([\d.]+)\)">/.exec(svg)?.[1] ?? 0);

describe.each([
  ["level 1", CONTEXT],
  ["level 2", CONTAINERS],
])("at %s", (_, script) => {
  test("a person is a silhouette: a head over a body with shoulders, one outline", () => {
    const svg = cardMarkup(cardOf(script, "P1"));
    const outline = shapeOf(svg);
    expect(outline).toStartWith('<path class="card-shape"');
    // One closed figure: the head is the long arc of a circle, over the top of the body.
    expect(outline.match(/Z/g)).toHaveLength(1);
    expect(outline).toMatch(/A(\d+) \1 0 1 1 /);
    expect(svg).not.toContain("card-person");
  });

  test("a person's id and words sit in its body, under its head", () => {
    const svg = cardMarkup(cardOf(script, "P1"));
    expect(stripDrop(svg)).toBeGreaterThanOrEqual(24);
    expect(yOf(svg, "card-label") - 12).toBeGreaterThan(stripDrop(svg) + 14);
  });

  test("an external system is grey: its outline is shaded in its kind's tone", () => {
    const svg = cardMarkup(cardOf(script, "X1"));
    expect(shapeOf(svg)).toContain('class="card-shape is-shaded"');
    expect(svg).toContain("--tone-light:#6B6B6B");
  });
});

describe("a database, at level 2", () => {
  test("is a cylinder: a lid, a side, a rounded foot", () => {
    const svg = cardMarkup(cardOf(CONTAINERS, "DB1"));
    const outline = shapeOf(svg);
    expect(outline).toStartWith('<path class="card-shape"');
    // The back of the lid, the foot, then the lid's front edge: three arcs.
    expect(outline.match(/A/g)).toHaveLength(3);
    expect(findFormat("c4-container")?.types.find((t) => t.id === "database")?.shape).toBe("cylinder");
  });

  test("keeps its id and its words under the lid", () => {
    const svg = cardMarkup(cardOf(CONTAINERS, "DB1"));
    expect(stripDrop(svg)).toBeGreaterThanOrEqual(12);
  });
});

describe("the other kinds", () => {
  test("keep their box, and no strip moves", () => {
    for (const [script, id] of [
      [CONTEXT, "Y1"],
      [CONTAINERS, "CT1"],
    ] as const) {
      const svg = cardMarkup(cardOf(script, id));
      expect(shapeOf(svg)).toStartWith('<rect class="card-shape"');
      expect(svg).not.toContain("card-strip");
    }
  });
});

describe("the shade of an external system", () => {
  const rule = /\.card-outline \.card-shape\.is-shaded \{[^}]*\}/.exec(SVG_STYLE)?.[0] ?? "";

  test("mixes its tone into the page, so a link under it stays hidden", () => {
    expect(rule).toContain(
      "color-mix(in srgb, light-dark(var(--tone-light), var(--tone-dark)) 12%, var(--sideco-bg, #FFFFFF))",
    );
    expect(rule).not.toContain("opacity");
  });

  test("leaves its grey words at 4.5:1 or more (WCAG 2.2 AA)", () => {
    // #6B6B6B mixed at 12% into white, then the grey of the words on it.
    const mixed = Math.round(0.12 * 0x6b + 0.88 * 0xff) / 255;
    const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    const [bg, ink] = [lin(mixed), lin(0x6b / 255)];
    expect((bg + 0.05) / (ink + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("the key under an exported C4", () => {
  const keyOf = (svg: string, kind: string): string =>
    new RegExp(`<g class="frame-key[^>]*>(.*?)<text [^>]*>${kind}</text></g>`).exec(svg)?.[1] ?? "";
  const svg = exportBoard(table(CONTAINERS).board(), "svg", { exportedAt: "2026-12-04T10:00:00.000Z" });

  test("draws each kind as its cards are: a silhouette, a cylinder, a grey box", () => {
    expect(keyOf(svg, "Person")).toStartWith('<path class="card-shape"');
    expect(keyOf(svg, "Database")).toStartWith('<path class="card-shape"');
    expect(keyOf(svg, "External system")).toStartWith('<rect class="card-shape is-shaded"');
    expect(keyOf(svg, "Container")).toStartWith('<rect class="card-shape"');
  });
});
