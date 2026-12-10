/**
 * Board to Mermaid, for documents that render it (GitHub, GitLab, most wikis).
 * Mermaid cannot say everything a board says; each export names what it drops in
 * a leading `%% lossy:` comment instead of dropping it silently.
 */

import { type Format, findFormat, laneName, lanesOf, wearsDone } from "../formats.ts";
import { DEFAULT_LOCALE, type Locale } from "../i18n.ts";
import { pilesOf } from "../layout/piles.ts";
import { messagesInOrder, participantsOf } from "../layout/sequence.ts";
import { framesOf, parentOf } from "../parent.ts";
import { techSaid } from "../render/labels.ts";
import { storiesByLane, storyLaneName } from "../story-lanes.ts";
import type { Board, Element } from "../workspace.ts";
import { lossesOf } from "./mermaid-losses.ts";
import { quadrantChart } from "./quadrant.ts";

/**
 * The board in Mermaid. Where the diagram drops the cards' details or the lanes' hints, it opens with a
 * `%% lossy:` line saying so (T681), after its front matter if it has one, which Mermaid reads first; `losses`
 * false leaves those out, for a document that carries them itself, as the Markdown export does.
 */
export function toMermaid(board: Board, locale: Locale = DEFAULT_LOCALE, losses = true): string {
  const format = findFormat(board.format);
  if (!format) return "flowchart TD";
  const c4 = C4_DIAGRAMS[format.id as keyof typeof C4_DIAGRAMS];
  const diagram = diagramOf(board, format, locale, c4);
  // C4's descriptions and a class's properties are the details: those diagrams keep them.
  const lost = losses
    ? lossesOf(board, format, locale, c4 !== undefined || format.id === "class-diagram")
    : [];
  if (lost.length === 0) return diagram;
  const front = /^---\n[\s\S]*?\n---\n/.exec(diagram)?.[0] ?? "";
  return `${front}${[...lost, diagram.slice(front.length)].join("\n")}`;
}

/** The board's diagram, in the kind of Mermaid that fits its workshop. */
function diagramOf(
  board: Board,
  format: Format,
  locale: Locale,
  c4: (typeof C4_DIAGRAMS)[keyof typeof C4_DIAGRAMS] | undefined,
): string {
  if (format.layout === "columns") return kanban(board, format, locale);
  if (c4) return c4Diagram(board, c4);
  if (format.id === "class-diagram") return classDiagram(board);
  if (format.layout === "sequence") return sequenceDiagram(board, format);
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
  } else lines.push(...graphLines(board, format));
  lines.push(...board.edges.map(flowLink));
  for (const type of format.types) {
    const ids = board.elements.filter((e) => e.type === type.id).map((e) => e.id);
    if (ids.length === 0) continue;
    lines.push(`  classDef ${type.id} fill:${type.fill},color:${type.ink},stroke:#00000033`);
    lines.push(`  class ${ids.join(",")} ${type.id}`);
  }
  return lines.join("\n");
}

/** The cards of a graph; a frame a subgraph, its cards in it (T486). */
function graphLines(board: Board, format: Format): string[] {
  return framedLines(
    board,
    framesOf(board),
    (frame) => [[`  subgraph ${frame.id}["${text(frame.label)}"]`], "  end"],
    (e) => node(e, format),
  );
}

/**
 * The cards of a diagram in the board's order, a frame's inside it, one level deep (T486): `frame`
 * gives the lines that open and close a frame, `card` a card's line.
 */
function framedLines(
  board: Board,
  held: Map<Element, Element[]>,
  frame: (e: Element) => [readonly string[], string],
  card: (e: Element, inFrame: boolean) => string,
): string[] {
  const inside = new Set([...held.values()].flat());
  return board.elements.flatMap((e) => {
    const cards = held.get(e);
    if (!cards) return inside.has(e) ? [] : [`  ${card(e, false)}`];
    const [open, close] = frame(e);
    return [...open, ...cards.map((c) => `    ${card(c, true)}`), close];
  });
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
  const held = framesOf(board);
  const lines = [diagram, `  title ${c4(board.title)}`];
  // A frame is a boundary, its cards in it (T486). A boundary takes no description and no link, which
  // Mermaid fails on: a frame with either is written in its boundary too, as a card that keeps them, the
  // boundary then under ID_frame (T490, N404). The switch is on purpose: a plain frame stays one box.
  lines.push(
    ...framedLines(
      board,
      held,
      (frame) => {
        const own = needsOwnCard(board, frame);
        const head = `  ${boundary(frame)}(${own ? `${frame.id}_frame` : frame.id}, "${c4(frame.label)}") {`;
        return [[head, ...(own ? [`    ${c4Element(board, frame, true)}`] : [])], "  }"];
      },
      (e, inFrame) => c4Element(board, e, inFrame),
    ),
    ...c4Relations(board),
  );
  return lines.join("\n");
}

/** Whether a frame says more than its name, a description or a link of its own: a boundary cannot. */
const needsOwnCard = (board: Board, frame: Element): boolean =>
  frame.detail !== undefined || board.edges.some((e) => e.src === frame.id || e.dst === frame.id);

/** A C4 card as its macro writes it, its description last; in a frame, without the ↳ the boundary says. */
function c4Element(board: Board, e: Element, inFrame: boolean): string {
  const { macro, tech } = C4_MACROS[e.type] ?? { macro: "System" };
  // Without the board's cards, labelSaid names no parent.
  const label = labelSaid(inFrame ? { format: board.format } : board, e);
  const args = [label, ...(tech ? [techSaid(e.labels)] : []), e.detail ?? ""];
  while (args.length > 1 && !args.at(-1)) args.pop();
  return `${macro}(${e.id}, ${args.map((arg) => `"${c4(arg)}"`).join(", ")})`;
}

/** The boundary a frame is written as: a system's, else Mermaid's plain one. */
const boundary = (e: Element): string => (e.type === "system" ? "System_Boundary" : "Boundary");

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
  // An impact / effort board (T670): a quadrantChart, its four lanes, which its workshop sets, its cells.
  if (format.grid)
    return [...lines, ...quadrantChart(board, format, locale, (e) => `${e.id} ${labelSaid(board, e)}`)].join(
      "\n",
    );
  // A retro's piles (T669): Mermaid has none, its cards are drawn loose.
  for (const [top, ...under] of pilesOf(board))
    lines.push(`%% lossy: ${top?.id} is a pile, on top of ${under.map((e) => e.id).join(", ")}: drawn loose`);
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

/**
 * Mermaid's sequenceDiagram (T586, S375): the participants in the order of their columns, the messages in the
 * order of their rows, a return dashed; nothing else (N332). A message without both ends is said, not drawn.
 */
function sequenceDiagram(board: Board, format: Format): string {
  const { said, lost } = messagesInOrder(board, format);
  const ends = new Set(said.flatMap((m) => [`${m.from}>${m.message.id}`, `${m.message.id}>${m.to}`]));
  // A link that is no message's end has no line of a sequenceDiagram: as a plain link laid before T584, or a
  // second receiver.
  const links = board.edges.filter((e) => !ends.has(`${e.src}>${e.dst}`));
  const lines = [
    ...lost.map((e) => `%% lossy: ${e.id} has no sender or no receiver: left out`),
    ...links.map((e) => `%% lossy: the link ${e.src} -> ${e.dst} is no message's end: left out`),
  ];
  lines.push("sequenceDiagram");
  for (const e of participantsOf(board, format))
    lines.push(`  participant ${e.id} as ${sequenceText(labelSaid(board, e))}`);
  for (const m of said)
    lines.push(
      `  ${m.from}${m.dashed ? "-->>" : "->>"}${m.to}: ${sequenceText(labelSaid(board, m.message))}`,
    );
  return lines.join("\n");
}

/** A name on a line of a sequenceDiagram: # and ; as Mermaid's entities, a line break a space, a wrap: kept. */
function sequenceText(label: string): string {
  return (
    label
      .replace(/[#;]/g, (c) => (c === "#" ? "#35;" : "#59;"))
      .replace(/\s*\r?\n\s*/g, " ")
      // Leading, wrap: and nowrap: are Mermaid's own words: their colon is written as an entity.
      .replace(/^(\s*(?:no)?wrap):/i, "$1#58;")
  );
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
