/**
 * Board to one self-contained HTML file: the drawing as inline SVG, the facts as
 * tables, no script and no network. This is what `sideco publish` serves.
 */

import { shownImages } from "../files-at.ts";
import { byFolder } from "../folders.ts";
import { boardPurpose, findFormat, laneName } from "../formats.ts";
import { DEFAULT_LOCALE, type Locale, WORDS } from "../i18n.ts";
import { layoutBoard } from "../layout/index.ts";
import { esc, sceneToSvg } from "../render/svg.ts";
import { laneCell, storiesByLane, storyLaneHint, storyLaneName } from "../story-lanes.ts";
import { threads } from "../threads.ts";
import type { Board, Element } from "../workspace.ts";
import type { ExportMeta } from "./markdown.ts";
import { labelSaid } from "./mermaid.ts";
import { byColumn, diagramFrame, diagramTitle } from "./notation.ts";
import { pilesSaid } from "./piles-said.ts";

export const PAGE_STYLE = `
:root { color-scheme: light dark; --sideco-bg: #FFFFFF; --sideco-ink: #1F2328; --sideco-muted: #59636E; --sideco-faint: #8C959F; --sideco-rule: #E3E6EA; --sideco-lane: #F3F4F6; --sideco-conn: #6E7781; --sideco-link: #1A6FAE; }
@media (prefers-color-scheme: dark) {
  :root { --sideco-bg: #15181C; --sideco-ink: #E6EAEF; --sideco-muted: #A3ADB8; --sideco-faint: #7A8490; --sideco-rule: #2B3138; --sideco-lane: #1D2126; --sideco-conn: #8C959F; --sideco-link: #6CB6EE; }
}
* { box-sizing: border-box; }
body { margin: 0; padding: 32px 16px 64px; background: var(--sideco-bg); color: var(--sideco-ink); font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
main { max-width: 1100px; margin: 0 auto; }
h1 { font-size: 26px; margin: 0 0 4px; }
h2 { font-size: 17px; margin: 32px 0 8px; }
.meta { color: var(--sideco-muted); margin: 0 0 20px; }
.drawing { overflow-x: auto; border: 1px solid var(--sideco-rule); border-radius: 10px; padding: 8px; }
table { border-collapse: collapse; width: 100%; font-size: 14px; }
th, td { text-align: left; padding: 6px 10px; border-bottom: 1px solid var(--sideco-rule); vertical-align: top; }
th { color: var(--sideco-muted); font-weight: 600; }
td.id { font-weight: 700; white-space: nowrap; }
table.index { table-layout: fixed; }
.swatch { display: inline-block; width: 11px; height: 11px; border-radius: 2px; border: 1px solid rgba(0,0,0,.2); margin-right: 6px; vertical-align: -1px; }
ul { padding-left: 20px; }
a { color: var(--sideco-link); }
footer { margin-top: 40px; color: var(--sideco-faint); font-size: 13px; }
`;

export function toHtml(board: Board, meta: ExportMeta): string {
  const format = findFormat(board.format);
  const layout = format?.layout;
  const locale = meta.locale ?? DEFAULT_LOCALE;
  const w = WORDS[locale];
  const title = diagramTitle(board, locale);
  const where = layout === "timeline" || layout === "columns" ? w.column : undefined;
  const inLane = laneCell(board, locale);

  const rows = cardRows(board, locale, inLane, meta.imageSrc);

  const links = board.edges
    .map(
      (edge) =>
        `<tr><td class="id">${esc(edge.src)}</td><td class="id">${esc(edge.dst)}</td><td>${esc(edge.label ?? "")}</td></tr>`,
    )
    .join("\n");

  const notes = threads(board)
    .filter((thread) => !thread.resolved)
    .map((thread) => {
      const [first, ...replies] = thread.notes.map((n, index) => {
        const on = index === 0 && n.target ? ` (${esc(w.on(n.target))})` : "";
        return `<strong>${esc(n.id)}</strong>${on}, ${w.who[n.by]}${w.colon} ${shownImages(esc(n.text), meta.imageSrc)}`;
      });
      const answers = replies.map((reply) => `<li>${reply}</li>`).join("");
      return `<li>❓ ${first}${answers ? `<ul>${answers}</ul>` : ""}</li>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
<main>
<h1>${esc(title)}</h1>
<p class="meta">${format ? `<strong>${esc(format.name[locale])}</strong> — ${esc(boardPurpose(format, board, locale))}` : esc(board.format)}</p>
<div class="drawing">
${sceneToSvg(layoutBoard(board, locale, { colours: meta.colours }), title, diagramFrame(board, locale, false))}
</div>
<h2>${w.elements}</h2>
${
  board.elements.length === 0
    ? `<p>${w.noElement}</p>`
    : `<table><thead><tr><th>Id</th><th>Type</th><th>${w.title}</th>${where ? `<th>${where}</th>` : ""}${inLane ? `<th>${w.lane}</th>` : ""}<th>${w.detail}</th><th>${w.by}</th></tr></thead><tbody>\n${rows}\n</tbody></table>`
}
${lanesHtml(board, locale)}${pilesHtml(board, locale)}${links ? `<h2>${w.links}</h2>\n<table><thead><tr><th>${w.from}</th><th>${w.to}</th><th>${w.label}</th></tr></thead><tbody>\n${links}\n</tbody></table>` : ""}
${notes ? `<h2>${w.openQuestions}</h2>\n<ul>\n${notes}\n</ul>` : ""}
<footer>${w.source(`<code>${esc(board.id)}</code>`, board.changedSeq, esc(meta.exportedAt.slice(0, 10)))}</footer>
</main>
</body>
</html>
`;
}

/** The table of cards, a row per card in the order of the columns. */
function cardRows(
  board: Board,
  locale: Locale,
  inLane: ((e: Element) => string) | undefined,
  imageSrc: ExportMeta["imageSrc"],
): string {
  const format = findFormat(board.format);
  const layout = format?.layout;
  const type = (id: string) => format?.types.find((t) => t.id === id);
  const w = WORDS[locale];
  const lane = (id: string): string => laneName(format, board, id, locale);
  return [...board.elements]
    .sort((a, b) => a.col - b.col)
    .map((e) => {
      const t = type(e.type);
      const place =
        layout === "timeline"
          ? `<td>${e.col}</td>`
          : layout === "columns"
            ? `<td>${esc(lane(e.lane))}</td>`
            : "";
      return `<tr><td class="id">${esc(e.id)}</td><td><span class="swatch" style="background:${esc(t?.fill ?? "#E8EEF4")}"></span>${esc(t?.label[locale] ?? e.type)}</td><td>${esc(labelSaid(board, e))}</td>${place}${inLane ? `<td>${esc(inLane(e))}</td>` : ""}<td>${shownImages(esc(e.detail ?? ""), imageSrc)}</td><td>${w.who[e.by]}</td></tr>`;
    })
    .join("\n");
}

/** A retro's piles (T669), each in one item, its top first. */
function pilesHtml(board: Board, locale: Locale): string {
  const piles = pilesSaid(board, locale);
  if (piles.length === 0) return "";
  return `<h2>${WORDS[locale].piles}</h2>\n<ul>\n${piles.map((pile) => `<li>${esc(pile)}</li>`).join("\n")}\n</ul>\n`;
}

/** A section per lane of a story map, top to bottom, its stories in the order of the columns (T364, T404). */
function lanesHtml(board: Board, locale: Locale): string {
  const groups = storiesByLane(board);
  if (groups.length === 0) return "";
  const w = WORDS[locale];
  const sections = groups.map(({ lane, stories }) => {
    const items = byColumn(stories).map(
      (e) => `<li><strong>${esc(e.id)}</strong> ${esc(labelSaid(board, e))} (${w.column} ${e.col})</li>`,
    );
    // A version's description under its name, as a card's detail (T637).
    const goal = storyLaneHint(board, lane, locale);
    const said = goal ? `<p>${esc(goal)}</p>\n` : "";
    return `<h3>${esc(storyLaneName(board, lane, locale))}</h3>\n${said}${items.length > 0 ? `<ul>${items.join("")}</ul>` : `<p>${w.noElement}</p>`}`;
  });
  return `<h2>${w.lanes}</h2>\n${sections.join("\n")}\n`;
}

export interface IndexEntry {
  id: string;
  title: string;
  format: string;
  elements: number;
  /** The folder it is filed in (T688): the index groups by it, as the home page. */
  folder?: string;
}

export function toIndexHtml(title: string, boards: IndexEntry[], meta: ExportMeta): string {
  const locale = meta.locale ?? DEFAULT_LOCALE;
  const w = WORDS[locale];
  const row = (b: IndexEntry): string => {
    const name = findFormat(b.format)?.name[locale] ?? b.format;
    return `<tr><td><a href="${esc(b.id)}.html">${esc(b.title)}</a></td><td>${esc(name)}</td><td>${b.elements}</td><td><a href="${esc(b.id)}.md">Markdown</a> · <a href="${esc(b.id)}.svg">SVG</a> · <a href="${esc(b.id)}.model.json">JSON</a></td></tr>`;
  };
  const head = `<colgroup><col style="width:45%"><col style="width:25%"><col style="width:10%"><col></colgroup><thead><tr><th>${w.board}</th><th>${w.workshop}</th><th>${w.elements}</th><th>${w.otherFormats}</th></tr></thead>`;
  // The boards of no folder, then each folder under its name, as the home page shows them (T688).
  const tables = byFolder(boards)
    .map(
      ({ folder, boards: filed }) =>
        `${folder ? `<h2>${esc(folder)}</h2>\n` : ""}<table class="index">${head}<tbody>\n${filed.map(row).join("\n")}\n</tbody></table>`,
    )
    .join("\n");
  return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
<main>
<h1>${esc(title)}</h1>
<p class="meta">${w.published(boards.length, esc(meta.exportedAt.slice(0, 10)))}</p>
${tables}
</main>
</body>
</html>
`;
}
