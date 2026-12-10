/**
 * Board to a design note in Markdown: the diagram, then the facts as tables, then
 * what is still open. Written to be committed next to the code it describes.
 */

import { boardPurpose, findFormat, laneName } from "../formats.ts";
import { DEFAULT_LOCALE, type Locale, WORDS } from "../i18n.ts";
import { laneCell, storiesByLane, storyLaneHint, storyLaneName } from "../story-lanes.ts";
import { threads } from "../threads.ts";
import type { Board, Element, Thread } from "../workspace.ts";
import { labelSaid, toMermaid } from "./mermaid.ts";
import { byColumn, diagramTitle } from "./notation.ts";
import { pilesSaid } from "./piles-said.ts";

export interface ExportMeta {
  /** ISO date-time of the export. */
  exportedAt: string;
  /** The language of the document; English when absent. */
  locale?: Locale;
  /** Per key of label, the colour chosen for it in the project: the drawing wears it. */
  colours?: Readonly<Record<string, string>>;
  /** Where an html page finds an image cited, `files/<name>` (T395): none when it is not kept. The path by default. */
  imageSrc?: (path: string) => string | undefined;
  /** The name of the card the board details, read in its project: a json model says it with the id (T574). */
  originLabel?: string;
}

export function toMarkdown(board: Board, meta: ExportMeta): string {
  const format = findFormat(board.format);
  const layout = format?.layout;
  const locale = meta.locale ?? DEFAULT_LOCALE;
  const w = WORDS[locale];
  const typeLabel = (id: string): string => format?.types.find((t) => t.id === id)?.label[locale] ?? id;
  const laneLabel = (id: string): string => laneName(format, board, id, locale);
  const out: string[] = [`# ${diagramTitle(board, locale)}`, ""];

  if (format) out.push(`> **${format.name[locale]}** — ${boardPurpose(format, board, locale)}`, "");
  // The document keeps the details and the hints in its tables: its diagram need not say them lost (T681).
  out.push("```mermaid", toMermaid(board, locale, false), "```", "");
  out.push(w.source(`\`${board.id}\``, board.changedSeq, meta.exportedAt.slice(0, 10)), "");

  if (format?.framed) {
    out.push(`## ${w.key}`, "");
    for (const type of format.types)
      out.push(`- **${type.prefix}** ${type.label[locale]}${w.colon} ${type.hint[locale]}`);
    out.push("");
  }

  out.push(`## ${w.elements}`, "");
  if (board.elements.length === 0) out.push(w.noElement, "");
  else {
    const where = layout === "timeline" || layout === "columns" ? w.column : undefined;
    const inLane = laneCell(board, locale);
    const laneSaid = (e: Element): string[] => (inLane ? [inLane(e)] : []);
    out.push(
      row(["Id", "Type", w.title, ...(where ? [where] : []), ...(inLane ? [w.lane] : []), w.detail, w.by]),
    );
    out.push(row(["---", "---", "---", ...(where ? ["---"] : []), ...(inLane ? ["---"] : []), "---", "---"]));
    const sorted = [...board.elements].sort((a, b) => a.col - b.col);
    for (const e of sorted) {
      const place = layout === "timeline" ? [String(e.col)] : layout === "columns" ? [laneLabel(e.lane)] : [];
      out.push(
        row([
          e.id,
          typeLabel(e.type),
          labelSaid(board, e),
          ...place,
          ...laneSaid(e),
          e.detail ?? "",
          w.who[e.by],
        ]),
      );
    }
    out.push("", ...lanesSection(board, locale));
    const piles = pilesSaid(board, locale);
    if (piles.length > 0) out.push(`## ${w.piles}`, "", ...piles.map((pile) => `- ${inline(pile)}`), "");
  }

  if (board.edges.length > 0) {
    out.push(`## ${w.links}`, "", row([w.from, w.to, w.label]), row(["---", "---", "---"]));
    for (const edge of board.edges) out.push(row([edge.src, edge.dst, edge.label ?? ""]));
    out.push("");
  }

  const all = threads(board);
  const discussions = (title: string, mark: string, list: Thread[]): void => {
    if (list.length === 0) return;
    out.push(`## ${title}`, "");
    for (const thread of list) {
      thread.notes.forEach((n, index) => {
        const said = `${w.who[n.by]}${w.colon} ${inline(n.text)}`;
        out.push(
          index === 0
            ? `- ${mark} ${n.id}${n.target ? ` (${w.on(n.target)})` : ""}, ${said}`
            : `  - ${n.id}, ${said}`,
        );
      });
    }
    out.push("");
  };
  discussions(
    w.openQuestions,
    "❓",
    all.filter((thread) => !thread.resolved),
  );
  discussions(
    w.resolvedNotes,
    "✅",
    all.filter((thread) => thread.resolved),
  );
  return `${out.join("\n").trimEnd()}\n`;
}

/** A section per lane of a story map, top to bottom, its stories in the order of the columns (T364, T404). */
function lanesSection(board: Board, locale: Locale): string[] {
  const groups = storiesByLane(board);
  if (groups.length === 0) return [];
  const w = WORDS[locale];
  return [
    `## ${w.lanes}`,
    "",
    ...groups.flatMap(({ lane, stories }) => [
      `### ${inline(storyLaneName(board, lane, locale))}`,
      "",
      // A version's description under its name, as a card's detail (T637).
      ...((goal) => (goal ? [inline(goal), ""] : []))(storyLaneHint(board, lane, locale)),
      ...(stories.length === 0
        ? [w.noElement]
        : byColumn(stories).map(
            (e) => `- **${e.id}** ${inline(labelSaid(board, e))} (${w.column} ${e.col})`,
          )),
      "",
    ]),
  ];
}

function row(cells: string[]): string {
  return `| ${cells.map((c) => inline(c).replace(/\|/g, "\\|")).join(" | ")} |`;
}

function inline(text: string): string {
  return text.replace(/\s*\n\s*/g, " ").trim();
}
