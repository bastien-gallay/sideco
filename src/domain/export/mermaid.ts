/**
 * Board to Mermaid, for documents that render it (GitHub, GitLab, most wikis).
 * Mermaid cannot say everything a board says; each export names what it drops in
 * a leading `%% lossy:` comment instead of dropping it silently.
 */
import { type Format, findFormat, laneName, lanesOf, wearsDone } from "../formats.ts";
import { DEFAULT_LOCALE, type Locale } from "../i18n.ts";
import { parentOf } from "../parent.ts";
import { techSaid } from "../render/labels.ts";
import { storiesByLane, storyLaneName } from "../story-lanes.ts";
import type { Board, Element } from "../workspace.ts";

export function toMermaid(board: Board, locale: Locale = DEFAULT_LOCALE): string {
  const format = findFormat(board.format);
  if (!format) return "flowchart TD";
  if (format.layout === "columns") return kanban(board, format, locale);
  const c4 = C4_DIAGRAMS[format.id as keyof typeof C4_DIAGRAMS];
  if (c4) return c4Diagram(board, c4);
  if (format.id === "class-diagram") return classDiagram(board);
  return flowchart(board, format, locale);
}

/** A link of a flowchart: `-->` from its start to its end, `---` for a plain relation (T332). */
const flowLink = (e: Board["edges"][number]): string =>
  `  ${e.src} ${e.undirected ? "---" : "-->"}${e.label ? `|"${text(e.label)}"|` : ""} ${e.dst}`;

function flowchart(board: Board, format: Format, locale: Locale): string {
  const timeline = format.layout === "timeline";
  const lines: string[] = [];
  if (timeline) lines.push("%% lossy: the order of stickies inside a step is not kept");
  lines.push(timeline ? "flowchart LR" : "flowchart TD");

  if (timeline) {
    const columns = [...new Set(board.elements.map((e) => e.col))].sort((a, b) => a - b);
    for (const col of columns) {
      lines.push(`  subgraph step${col}["${col}"]`, "    direction TB");
      lines.push(...stepLines(board, format, col, locale));
      lines.push("  end");
    }
  } else {
    for (const e of board.elements) lines.push(`  ${node(e, format)}`);
  }
  lines.push(...board.edges.map(flowLink));
  for (const type of format.types) {
    const ids = board.elements.filter((e) => e.type === type.id).map((e) => e.id);
    if (ids.length === 0) continue;
    lines.push(`  classDef ${type.id} fill:${type.fill},color:${type.ink},stroke:#00000033`);
    lines.push(`  class ${ids.join(",")} ${type.id}`);
  }
  return lines.join("\n");
}

/**
 * The cards of a step; of a story map in lanes, the stories of each lane in a box of
 * their own inside the step, named after it (T364, T404).
 */
function stepLines(board: Board, format: Format, col: number, locale: Locale): string[] {
  const here = board.elements.filter((e) => e.col === col);
  const groups = storiesByLane(board, here);
  const inLane = (e: Element): boolean => groups.length > 0 && e.type === format.sliced;
  return [
    ...here.filter((e) => !inLane(e)).map((e) => `    ${node(e, format)}`),
    ...groups.flatMap(({ lane, stories }) =>
      stories.length === 0
        ? []
        : [
            `    subgraph step${col}_${lane.replace(/-/g, "_")}["${text(storyLaneName(board, lane, locale))}"]`,
            ...stories.map((e) => `      ${node(e, format)}`),
            "    end",
          ],
    ),
  ];
}

/** Mermaid's C4 diagram for each C4 workshop, level 1 and level 2 (T415). */
const C4_DIAGRAMS = { "c4-context": "C4Context", "c4-container": "C4Container" } as const;

/** Each C4 kind's macro, and whether it takes a technology before its description (T415). */
const C4_MACROS: Record<string, { macro: string; tech?: true }> = {
  person: { macro: "Person" },
  system: { macro: "System" },
  external: { macro: "System_Ext" },
  container: { macro: "Container", tech: true },
  database: { macro: "ContainerDb", tech: true },
};

/**
 * Mermaid's own C4 notation, level 1 or 2: a card's detail is its description, a
 * container's tech: labels its technology, a link's label what it does.
 */
function c4Diagram(board: Board, diagram: (typeof C4_DIAGRAMS)[keyof typeof C4_DIAGRAMS]): string {
  const lines = [diagram, `  title ${c4(board.title)}`];
  for (const e of board.elements) {
    const { macro, tech } = C4_MACROS[e.type] ?? { macro: "System" };
    const args = [labelSaid(board, e), ...(tech ? [techSaid(e.labels)] : []), e.detail ?? ""];
    while (args.length > 1 && !args.at(-1)) args.pop();
    lines.push(`  ${macro}(${e.id}, ${args.map((arg) => `"${c4(arg)}"`).join(", ")})`);
  }
  lines.push(...c4Relations(board));
  return lines.join("\n");
}

/** The links of a C4 diagram. C4 has no relation without a direction: BiRel draws one with an arrow at each end, and says so (T332). */
function c4Relations(board: Board): string[] {
  const lines = board.edges.map(
    (e) => `  ${e.undirected ? "BiRel" : "Rel"}(${e.src}, ${e.dst}, "${c4(e.label ?? "")}")`,
  );
  if (board.edges.some((e) => e.undirected))
    lines.push("%% approximate: a link without a direction is written BiRel, an arrow at each end");
  return lines;
}

/** Inside a C4 string, which takes no escape: a double quote becomes a single one, a line break a space. */
function c4(said: string): string {
  return said.replace(/"/g, "'").replace(/\s*\n\s*/g, " ");
}

function node(e: Element, format: Format): string {
  const label = `"${text(labelSaid({ format: format.id }, e))}"`;
  const shape = format.types.find((t) => t.id === e.type)?.shape;
  if (shape === "diamond") return `${e.id}{${label}}`;
  if (shape === "pill" || shape === "person") return `${e.id}([${label}])`;
  return `${e.id}[${label}]`;
}

function kanban(board: Board, format: Format, locale: Locale): string {
  const lines: string[] = [];
  if (board.edges.length > 0) lines.push("%% lossy: links between cards are not kept");
  lines.push("kanban");
  for (const lane of lanesOf(board)) {
    lines.push(`  ${lane}[${plain(laneName(format, board, lane, locale))}]`);
    for (const e of board.elements)
      if (e.lane === lane) lines.push(`    ${e.id}[${plain(`${e.id} ${labelSaid(board, e)}`)}]`);
  }
  return lines.join("\n");
}

/** A card's label as a text export says it: a card marked done wears the sign, since nothing is struck through there. */
export function labelSaid(
  board: { format: string; elements?: Element[] },
  e: Pick<Element, "label" | "done" | "type" | "parent">,
): string {
  // The card it is a part of, as the page wears it (T455): one that still holds it.
  const parent = board.elements && parentOf({ format: board.format, elements: board.elements }, e);
  const label = parent ? `${e.label} ↳ ${parent.id}` : e.label;
  return wearsDone(board, e) ? `✓ ${label}` : label;
}

/**
 * Mermaid's classDiagram (T411): a class a card, its properties as written, one a
 * line, which Mermaid reads itself (+ - # ~ and the rest); a link an association
 * named by its label. A brace would end the class: it is left out.
 */
function classDiagram(board: Board): string {
  const lines = ["---", `title: ${plain(board.title)}`, "---", "classDiagram"];
  for (const e of board.elements) {
    const name = `  class ${e.id}["${text(labelSaid(board, e))}"]`;
    const props = (e.detail ?? "")
      .split("\n")
      .map((line) => line.replace(/[{}]/g, "").trim())
      .filter(Boolean);
    lines.push(props.length === 0 ? name : [`${name} {`, ...props.map((p) => `    ${p}`), "  }"].join("\n"));
  }
  for (const edge of board.edges)
    lines.push(
      `  ${edge.src} ${edge.undirected ? "--" : "-->"} ${edge.dst}${edge.label ? ` : ${relationLabel(edge.label)}` : ""}`,
    );
  return lines.join("\n");
}

/** A relation's label, after its colon, where ; and : end it for Mermaid (checked with mmdc). */
function relationLabel(label: string): string {
  return label.replace(/[;:]/g, " ").replace(/\s+/g, " ").trim();
}

/** Inside a quoted Mermaid label. */
function text(label: string): string {
  return label.replace(/"/g, "#quot;").replace(/\n/g, " ");
}

/** Inside an unquoted Mermaid label, where brackets end it. */
function plain(label: string): string {
  return label
    .replace(/[[\]{}()"]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
