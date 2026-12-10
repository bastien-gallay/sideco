/**
 * An export says what it drops (S524, T681, criterion C3): Mermaid, a `%% lossy:` line for the details of the
 * cards where its diagram has no room for them, and for the hints of the lanes; an Excalidraw drawing writes
 * a card's detail on it where the svg does, a C4 description or a class's properties.
 */
import { describe, expect, test } from "bun:test";
import { exportBoard } from "../../src/domain/export/index.ts";
import { toMermaid } from "../../src/domain/export/mermaid.ts";
import { FORMATS } from "../../src/domain/formats.ts";
import { table } from "../support.ts";

const META = { exportedAt: "2026-12-10T10:00:00.000Z" };

/** A board of the workshop with one card of its first kind, its detail given or not. */
function oneCard(format: string, detail?: string) {
  const f = FORMATS.find((x) => x.id === format);
  const lane = f?.layout === "columns" ? ` --lane ${f.lanes[0]?.id ?? "todo"}` : "";
  const said = detail ? ` --detail "${detail}"` : "";
  return table(
    `board new "B" --format ${format} --id w\nadd ${f?.types[0]?.id} "Carte"${lane}${said}`,
  ).board();
}

/** The workshops whose Mermaid diagram carries a card's detail: C4's description, a class's properties. */
const KEEPS = ["c4-context", "c4-container", "class-diagram"];

describe("Mermaid says the details and the hints it drops (T681)", () => {
  test.each(FORMATS.map((f) => f.id))("%s: a detail kept, or its loss said", (format) => {
    const mermaid = toMermaid(oneCard(format, "Zunique"));
    const lost = /^%% lossy: the details of the cards are not kept: \w+\d+$/m.test(mermaid);
    expect({ format, kept: mermaid.includes("Zunique"), lost }).toEqual({
      format,
      kept: KEEPS.includes(format),
      lost: !KEEPS.includes(format),
    });
  });

  test("no detail, nothing said lost", () => {
    for (const f of FORMATS) expect(toMermaid(oneCard(f.id))).not.toContain("the details of the cards");
  });

  test("the hints of the lanes, the workshop's or the board's own, said lost", () => {
    expect(toMermaid(oneCard("impact-effort"))).toContain("%% lossy: the hints of the lanes are not kept\n");
    expect(toMermaid(oneCard("kanban"))).not.toContain("the hints of the lanes");
    const hinted = table('board new "K" --format kanban --id w\nlane hint todo "Ce qui attend"').board();
    expect(toMermaid(hinted)).toContain("%% lossy: the hints of the lanes are not kept\n");
  });

  test("the md export, whose tables keep the details and the hints, does not say them lost", () => {
    const md = exportBoard(oneCard("impact-effort", "Zunique"), "md", META);
    expect(md).toContain("Zunique");
    expect(md).not.toMatch(/the details of the cards|the hints of the lanes/);
  });

  test("a class's braces said lost, after the diagram's front matter, which Mermaid reads first", () => {
    const mermaid = toMermaid(oneCard("class-diagram", "items: Map<{k}, v>"));
    expect(mermaid).toMatch(
      /^---\ntitle: B\n---\n%% lossy: the braces of these properties are not kept: CL\d+\nclassDiagram\n/,
    );
  });

  test("a hint of spaces only is no hint", () => {
    const blank = table('board new "K" --format kanban --id w\nlane hint todo "   "').board();
    expect(toMermaid(blank)).not.toContain("the hints of the lanes");
  });
});

describe("Excalidraw writes a detail where the svg does (T681)", () => {
  const texts = (format: string, detail: string) =>
    JSON.parse(exportBoard(oneCard(format, detail), "excalidraw", META))
      .elements.filter((e: { type: string }) => e.type === "text")
      .map((e: { text: string }) => e.text)
      .join("\n");

  test("a C4 system's description, under its name", () => {
    expect(texts("c4-context", "Vend le café")).toContain("Carte\nVend le café");
  });

  test("the whole detail kept as the text Excalidraw lays out again, past the lines the card shows", () => {
    const many = Array.from({ length: 12 }, (_, i) => `p${i}: int`).join("\\n");
    const text = JSON.parse(exportBoard(oneCard("class-diagram", many), "excalidraw", META)).elements.find(
      (e: { type: string; containerId?: string }) => e.type === "text" && e.containerId,
    );
    expect(text.originalText).toContain("p11: int");
  });

  test("a frame's head holds its name only, its description left to the svg's room", () => {
    const framed = table(
      'board new "C" --format c4-container --id w\nadd system "Boutique" --detail "Vend le café" --alias y\nadd container "API" --alias a\nattach @a @y',
    ).board();
    const texts = JSON.parse(exportBoard(framed, "excalidraw", META))
      .elements.filter((e: { type: string }) => e.type === "text")
      .map((e: { text: string }) => e.text);
    expect(texts.some((t: string) => t.includes("Vend le café"))).toBe(false);
  });

  test("a class's properties, one a line", () => {
    expect(texts("class-diagram", "id: string\\ntotal: number")).toContain("id: string\ntotal: number");
  });
});
