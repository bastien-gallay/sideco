/**
 * Scene to SVG. The same markup is used by the static export and by the live
 * page, so a published diagram looks like the board it came from. Its style is
 * in svg-style.ts.
 */

import {
  type Arrow,
  type Band,
  BLURB_H,
  blurbHeight,
  type Card,
  type Connector,
  cardName,
  drawnShort,
  FRAME_HEAD,
  headOf,
  KIND_H,
  LINE_H,
  labelsHeight,
  pileSize,
  type Scene,
  SHEET_STEP,
  sheetCount,
  sheetsOf,
  wrap,
} from "../layout/scene.ts";
import { inset, shapeMarkup } from "./card-shapes.ts";
import { esc } from "./escape.ts";
import { type Frame, frameMarkup, frameRoom } from "./frame.ts";
import { cardChipText, chipText, labelColours } from "./labels.ts";
import { connectorName, groundedName } from "./link-names.ts";
import { SVG_STYLE } from "./svg-style.ts";

const ID_STRIP = 14;

export { esc, SVG_STYLE };

/** A frame, when the notation asks for one, goes round the drawing: its heading over it, its key under it. */
export function sceneToSvg(scene: Scene, title: string, frame?: Frame): string {
  const room = frameRoom(frame);
  const w = Math.max(scene.width, room.width, 1);
  const h = Math.max(scene.height, 1) + room.top + room.bottom;
  const drawing = [
    ...scene.bands.map(bandMarkup),
    ...scene.connectors.map(connectorMarkup),
    ...scene.cards.map((c) => `<g transform="translate(${c.x} ${c.y})">${cardMarkup(c)}</g>`),
  ];
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" class="sideco-board" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(title)}">`,
    `<title>${esc(title)}</title>`,
    `<style>${SVG_STYLE}</style>`,
    arrowDefs(),
    ...(room.top > 0 ? [`<g transform="translate(0 ${room.top})">`, ...drawing, "</g>"] : drawing),
    ...(frame ? frameMarkup(frame, room.top + Math.max(scene.height, 1)) : []),
    "</svg>",
  ].join("\n");
}

/** The arrow of a link; the page also draws a lit one, and a dot where a lit link starts (S325). */
export function arrowDefs(): string {
  const arrow = (id: string): string =>
    `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path class="${id}" d="M0 0L10 5L0 10z"/></marker>`;
  const origin = `<marker id="sideco-origin" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5"><circle class="sideco-origin" cx="5" cy="5" r="4"/></marker>`;
  return `<defs>${arrow("sideco-arrow")}${arrow("sideco-arrow-lit")}${origin}</defs>`;
}

/** The baseline of an activity's name in the frozen headings, under the step numbers (S499, T680). */
const HEAD_LINE = 38;
/** About how wide a character of an activity's head is, to keep its name clear of its tally. */
const HEAD_CHAR_W = 6.6;
/** The room an activity's name keeps in its head before its tally gives way: a step caption's (CAPTION_CHARS). */
const HEAD_NAME_CHARS = 26;

export function bandMarkup(b: Band): string {
  const mid = b.y + b.h / 2;
  switch (b.kind) {
    case "step": {
      // A story map's step also says its step card, under its activity's head (activityHead), shown only once those
      // rows have scrolled away.
      const caption = (b.caption ?? [])
        .map(
          (line, i) =>
            `<text class="step-caption" data-col="${esc(b.id)}" x="${b.x + b.w / 2}" y="${HEAD_LINE + 15 * (i + 1)}">${esc(line)}</text>`,
        )
        .join("");
      return `<g class="band band-step"><line class="band-rule" x1="${b.x}" y1="0" x2="${b.x}" y2="${b.h}"/><text class="band-step-label" data-col="${esc(b.id)}" x="${b.x + b.w / 2}" y="20">${esc(b.label)}</text>${caption}</g>`;
    }
    case "row":
      return `<g class="band band-row"><line class="band-rule" x1="0" y1="${b.y}" x2="${b.w}" y2="${b.y}"/><rect x="12" y="${mid - 6}" width="12" height="12" rx="2" fill="${esc(b.swatch ?? "#E8EEF4")}" stroke="rgba(0,0,0,.2)"/><text class="band-label" x="32" y="${mid + 4}">${esc(b.label)}</text></g>`;
    case "axis": {
      // The name runs along its axis, and an arrow says which way it grows: up, or to the right.
      const cx = b.x + b.w / 2;
      const turn = b.id === "y" ? ` transform="rotate(-90 ${cx} ${mid})"` : "";
      // Its two ends are named where they are: low where it starts, high where it ends.
      const half = (b.id === "y" ? b.h : b.w) / 2 - 8;
      const axis = `data-axis="${esc(b.id)}"`;
      const end = (cls: string, bound: string, x: number, word: string | undefined): string =>
        word
          ? `<text class="${cls}" x="${x}" y="${mid + 4}"${turn} ${axis} data-bound="${bound}">${esc(word)}</text>`
          : "";
      return `<g class="band band-axis"><text class="axis-label" x="${cx}" y="${mid + 4}"${turn} ${axis}>${esc(b.label)} →</text>${end("axis-bound", "low", cx - half, b.low)}${end("axis-bound is-high", "high", cx + half, b.high)}</g>`;
    }
    case "activity":
      return activityMarkup(b);
    case "slice":
      return storyLaneMarkup(b, mid);
    case "lane":
      // Folded, the whole band opens it: its background says so to the page.
      return `<g class="band band-lane${b.folded ? " is-folded" : ""}"><rect class="lane-bg"${b.folded ? ` data-fold="${esc(b.id)}"` : ""}${laneWindow(b)} x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="10"/>${b.folded ? foldedHeading(b) : laneHeading(b)}</g>`;
  }
}

/** Where a story map's lane chevron stands, its right edge, before its name (T609). */
const SLICE_FOLD_X = 24;
/** Between the chevron and the name. */
const CHEVRON_GAP = 6;
/** From the foot of a lane's name line up to its baseline. */
const TITLE_DESCENT = 6;
/** From a lane's name down to the baseline of its tally, in the margin. */
const TALLY_DROP = 20;

/** A lane's name as drawn, and where it starts: folded, followed by how many stories it keeps. */
const sliceName = (b: Band): { x: number; text: string } => ({
  x: b.folded === undefined ? 12 : SLICE_FOLD_X + CHEVRON_GAP,
  text: b.folded ? `${b.label} · ${b.tally ?? b.count ?? 0}` : b.label,
});

/**
 * A band of stories across the board, a rule on top and its name on its top line (S376, T609);
 * where a reader folds, its chevron before its name (T609). Folded (T400), a strip the whole band of
 * which opens it, its name followed by how many stories it keeps.
 */
function storyLaneMarkup(b: Band, mid: number): string {
  // Open, its name on the top line of the lane, across it, over its stories; folded, along its strip (T609).
  const line = b.folded ? mid + 4 : b.y + (b.head ?? 0) - TITLE_DESCENT;
  // Its chevron before its name, on the same line.
  const fold = b.folded === undefined ? "" : foldButton(b, SLICE_FOLD_X, line);
  const { x, text: name } = sliceName(b);
  // Open, in the margin under its name: its buttons where a reader folds (S503), then how far it has come (T523).
  // Its buttons keep 8 px clear of its name (T620): their row, and the tally beside them, a little lower.
  const buttons = b.folded === false;
  const row = line + TALLY_DROP + (buttons ? ICON_DROP : 0);
  const icons = buttons ? focusButton(b, row) : "";
  const tally =
    b.tally && !b.folded
      ? `<text class="slice-tally" x="${12 + (buttons ? ICON_W : 0)}" y="${row}">${esc(b.tally)}</text>`
      : "";
  const strip = b.folded
    ? `<rect class="lane-bg" data-fold="${esc(b.id)}" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}"/>`
    : "";
  // One ground under its line of name, from the margin's start to the lane's end (T620).
  const ground = `<rect class="slice-head" x="0" y="${b.y}" width="${b.x + b.w}" height="${b.folded ? b.h : (b.head ?? 0)}"/>`;
  return `<g class="band band-slice${b.folded ? " is-folded" : ""}">${strip}${ground}<line class="slice-rule" x1="${b.x}" y1="${b.y}" x2="${b.x + b.w}" y2="${b.y}"/><text class="slice-label" x="${x}" y="${line}" data-lane="${esc(b.id)}"${b.folded ? ` data-fold="${esc(b.id)}"` : ""}>${esc(name)}</text>${icons}${tally}${fold}</g>`;
}

/** The room a button of a version takes in its row, under its name: another (T637) stands after it. */
const ICON_W = 22;
/** How much lower than a tally alone the row of a version's buttons stands, clear of its name. */
const ICON_DROP = 6;

/**
 * The button that puts an open version in focus (S503), or takes it out: in the margin under the name, clear of
 * the chevron that folds it and of the strip that opens a folded one; the first of the version's buttons.
 */
function focusButton(b: Band, y: number): string {
  return headButton(
    `lane-focus${b.focused ? " is-on" : ""}`,
    ["version-focus", b.id],
    ["pressed", b.focused === true],
    b.focusSaid,
    12,
    y,
    "◎",
  );
}

/**
 * The columns an activity owns, in its colour, behind its cards (T370); its name for who points at it, and
 * where a reader folds, its button. Folded (T416), it is drawn as a folded lane: its button, its count, its name.
 */
function activityMarkup(b: Band): string {
  if (b.folded)
    return `<g class="band band-activity is-folded"><rect class="lane-bg" data-fold="${esc(b.id)}" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="10"/>${foldedHeading(b)}</g>`;
  // In the gap after its last column, clear of the card there.
  const fold = b.folded === false ? foldButton(b, b.x + b.w + 3, b.y + 18) : "";
  // Under its cards, in the room its row keeps for it (T523).
  const tally = b.tally
    ? `<text class="activity-tally" x="${b.x + 8}" y="${b.y + b.h - 6}">${esc(b.tally)}</text>`
    : "";
  return `<g class="band band-activity"><rect class="activity-span" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="10"${b.swatch ? ` fill="${esc(b.swatch)}"` : ""}/><title>${esc(b.label)}</title>${tally}${fold}</g>`;
}

/**
 * An activity of a story map in the frozen headings, once its band has scrolled away (S499, T680): its name once,
 * between its bounds, then its tally and its chevron, which folds it as the band's does (data-fold); the keyboard,
 * and whatever looks for the band's chevron (.lane-fold), keep to the band's own.
 */
export function activityHead(b: Band): string {
  const right = b.x + b.w;
  const fold =
    b.folded === false ? foldButton(b, right - 4, HEAD_LINE + 2, "heads-activity-fold", false) : "";
  const tallyEnd = right - (fold ? 18 : 6);
  const roomFor = (beside: string): number =>
    Math.max(1, Math.floor((tallyEnd - beside.length * HEAD_CHAR_W - b.x - 16) / HEAD_CHAR_W));
  const label = b.label.replace(/\s+/g, " ").trim();
  // Its name keeps the room a step's caption has: too narrow for both, the tally gives way; the band still says it.
  const said = b.tally && roomFor(b.tally) >= Math.min(label.length, HEAD_NAME_CHARS) ? b.tally : "";
  const tally = said
    ? `<text class="heads-activity-tally" x="${tallyEnd}" y="${HEAD_LINE}">${esc(said)}</text>`
    : "";
  // Cut where its room ends, as a step's caption is: the whole name in a tooltip.
  const short = wrap(label, roomFor(said), 1)[0] ?? "";
  const name = short === label ? esc(label) : `<title>${esc(label)}</title>${esc(short)}`;
  return `<g class="heads-activity" data-x="${b.x}" data-w="${b.w}"><rect class="heads-activity-span" x="${b.x}" y="${HEAD_LINE - 12}" width="${b.w}" height="17" rx="5"${b.swatch ? ` fill="${esc(b.swatch)}"` : ""}/><text class="heads-activity-label" x="${b.x + 8}" y="${HEAD_LINE}">${name}</text>${tally}${fold}</g>`;
}

/** The button that folds a lane, or opens it folded: a chevron that says which way, reached by the keyboard. */
function foldButton(b: Band, x: number, y: number, cls = "lane-fold", focusable = true): string {
  return headButton(
    `${cls}${b.folded ? " is-shut" : ""}`,
    ["fold", b.id],
    ["expanded", !b.folded],
    b.foldSaid,
    x,
    y,
    b.folded ? "›" : "‹",
    focusable,
  );
}

/** A button drawn in a heading, reached by the keyboard: what it carries for the page, its state, what it says. */
function headButton(
  cls: string,
  [name, value]: [string, string],
  [aria, on]: [string, boolean],
  said: string | undefined,
  x: number,
  y: number,
  glyph: string,
  focusable = true,
): string {
  // Not focusable: a copy of a button the keyboard reaches elsewhere, hidden from it and from what reads the page.
  const reach = focusable ? 'tabindex="0"' : 'tabindex="-1" aria-hidden="true"';
  return `<text class="${cls}" data-${name}="${esc(value)}" role="button" ${reach} aria-${aria}="${on}" aria-label="${esc(said ?? "")}" x="${x}" y="${y}">${glyph}</text>`;
}

/** What a column that scrolls alone (S306) says to the page: its lane. How far it is scrolled is not drawn: the names stay in place while it scrolls. */
function laneWindow(b: Band): string {
  if (b.above === undefined) return "";
  return ` data-lane-box="${esc(b.id)}"`;
}

/** Across the top of a lane: its name, how many cards it holds, and what it stands for when it says so. */
function laneHeading(b: Band): string {
  // The name moves up to leave the second line to the hint.
  const y = b.y + (b.hint ? 21 : 27);
  const hint = b.hint
    ? `<text class="lane-hint" x="${b.x + 14}" y="${b.y + 37}" data-lane="${esc(b.id)}">${esc(b.hint)}</text>`
    : "";
  // Where a reader may fold it, the count moves over for the button.
  const fold = b.folded === undefined ? "" : foldButton(b, b.x + b.w - 14, y);
  return `<text class="lane-label" x="${b.x + 14}" y="${y}" data-lane="${esc(b.id)}">${esc(b.label)}</text><text class="lane-count" x="${b.x + b.w - (fold ? 32 : 14)}" y="${y}">${b.count ?? 0}</text>${fold}${hint}`;
}

/** The most of a lane's name a folded band says upright; the button says it whole. */
const UPRIGHT_CHARS = 22;

/** Down a folded lane: its button, how many cards it keeps, then its name upright. */
function foldedHeading(b: Band): string {
  const mid = b.x + b.w / 2;
  // By whole characters: a name is never cut through the middle of one.
  const chars = [...b.label];
  const name = chars.length > UPRIGHT_CHARS ? `${chars.slice(0, UPRIGHT_CHARS - 1).join("")}…` : b.label;
  const down = b.y + 64;
  return `${foldButton(b, mid, b.y + 25)}<text class="lane-count is-folded" x="${mid}" y="${b.y + 46}">${b.count ?? 0}</text><text class="lane-label is-upright" x="${mid - 4}" y="${down}" transform="rotate(90 ${mid - 4} ${down})" data-fold="${esc(b.id)}">${esc(name)}</text>`;
}

export function connectorMarkup(c: Connector): string {
  const label = !c.label
    ? ""
    : c.unwritten
      ? `<title>${esc(c.label)}</title>`
      : connectorName(c.label, c.labelX, c.labelY);
  const dashed = c.dashed ? ' stroke-dasharray="6 4"' : "";
  return `<g class="conn" data-src="${esc(c.src)}" data-dst="${esc(c.dst)}"><path d="${c.d}"${c.undirected ? "" : ' marker-end="url(#sideco-arrow)"'}${dashed}/>${label}</g>`;
}

/** A card drawn at the origin; the caller positions it. In outline, it wears the tones of its kind. */
export function cardMarkup(c: Card): string {
  if (c.arrow) return arrowCardMarkup(c, c.arrow);
  const head = headOf(c.shape);
  const parts = c.frame
    ? frameCardMarkup(c)
    : [
        sheetsMarkup(c),
        `<title>${esc(tooltip(c))}</title>`,
        shapeMarkup(c),
        stripMarkup(c, head),
        wordsMarkup(c, head),
        labelsMarkup(c),
        pileCountMarkup(c),
      ].join("");
  if (!c.tone) return parts;
  return `<g class="card-outline" style="--tone-light:${esc(c.tone.light)};--tone-dark:${esc(c.tone.dark)}">${parts}</g>`;
}

/**
 * A sequence's message (T585): its arrow across its row, its name above it, on a band that takes the pointer
 * as a sticky would. Its open notes are counted at the right end of its row.
 */
function arrowCardMarkup(c: Card, a: Arrow): string {
  const dashed = a.dashed ? ' stroke-dasharray="6 4"' : "";
  return [
    `<title>${esc(tooltip(c))}</title>`,
    `<rect class="card-arrow-hit" width="${c.w}" height="${c.h}" fill="transparent"/>`,
    `<path class="card-arrow" d="${a.d}" marker-end="url(#sideco-arrow)"${dashed}/>`,
    c.label ? groundedName(c.label, a.nameX, a.nameY, a.nameWidth) : "",
    c.notes > 0 ? badge("card-notes", c.w - 3, 3, String(c.notes)) : "",
  ].join("");
}

/**
 * A frame round the cards it holds (S456): open inside, so that they and the links show through. Its
 * head takes the pointer, as a card does: its id and its marks, then its name and its kind.
 */
function frameCardMarkup(c: Card): string {
  const kind = c.kind ? ` <tspan class="card-kind">${esc(c.kind)}</tspan>` : "";
  return [
    `<title>${esc(tooltip(c))}</title>`,
    `<rect class="card-frame" width="${c.w}" height="${c.h}" rx="8" fill="none" stroke="${esc(c.fill)}"/>`,
    `<rect class="card-frame-head" width="${c.w}" height="${FRAME_HEAD}" fill="transparent"/>`,
    stripMarkup(c, 0),
    `<text class="card-frame-name" x="${8 + inset(c)}" y="${FRAME_HEAD - 14}" fill="${esc(c.ink)}">${esc(c.label)}${kind}</text>`,
  ].join("");
}

/** Behind the top of a pile (T458), a sheet for each card under it, a few at most, each a step further down and right. */
function sheetsMarkup(c: Card): string {
  const sheets = sheetCount(c.pile);
  const short = drawnShort(c.pile);
  return Array.from({ length: sheets }, (_, i) => {
    const at = (sheets - i) * SHEET_STEP;
    // Past four cards, the last sheet is dotted: there are more under it (T461).
    const more = short && i === 0 ? " is-more" : "";
    return `<rect class="card-sheet${more}" x="${at}" y="${at}" width="${c.w}" height="${c.h}" rx="4" fill="${esc(c.fill)}" stroke="rgba(0,0,0,0.25)"/>`;
  }).join("");
}

/** A round count at a corner: the notes of a card, the cards of a pile. */
const badge = (cls: string, x: number, y: number, count: string): string =>
  `<g class="${cls}"><circle cx="${x}" cy="${y}" r="9"/><text x="${x}" y="${y + 3.5}">${count}</text></g>`;

/** The token at the foot of a pile drawn short, over it: how many cards it holds, its top included (T461). */
function pileCountMarkup(c: Card): string {
  if (!drawnShort(c.pile)) return "";
  const out = sheetsOf(c.pile);
  return badge("card-pile-count", c.w + out - 9, c.h + out - 9, `×${pileSize(c.pile)}`);
}

/** The id and the marks beside it, at the top of the card, or under what its shape puts above them. */
function stripMarkup(c: Card, head: number): string {
  const strip = [
    `<text class="card-id" x="${8 + inset(c)}" y="14" fill="${esc(c.ink)}">${esc(c.id)}</text>`,
    c.done ? `<text class="card-done" x="${doneX(c)}" y="14" fill="${esc(c.ink)}">✓</text>` : "",
    // Its kin follows the id, after the tick when it wears one.
    c.kin
      ? `<text class="card-kin" x="${doneX(c) + (c.done ? 14 : 0)}" y="14" fill="${esc(c.ink)}"${c.up ? ` data-go="${esc(c.up)}"` : ""}>${esc(c.kin)}</text>`
      : "",
    // The glyph is small; the target around it is not: 22 by 24, under it, so a finger takes it too.
    c.hasDetail
      ? `<rect class="card-detail-hit" x="${detailX(c) - 15}" y="0" width="22" height="24" fill="transparent"/><text class="card-detail" x="${detailX(c)}" y="14" fill="${esc(c.ink)}">≡</text>`
      : "",
    c.notes > 0 ? badge("card-notes", c.w - 3, 3, String(c.notes)) : "",
  ].join("");
  return head > 0 ? `<g class="card-strip" transform="translate(0 ${head})">${strip}</g>` : strip;
}

/** The name, what the card is, and the description under them: one block, centred below the strip of the id. */
function wordsMarkup(c: Card, head: number): string {
  const said = c.blurb ?? [];
  const kindH = c.kind ? KIND_H : 0;
  const block = c.lines.length * LINE_H + kindH + blurbHeight(said.length);
  // A row of labels takes the foot of the card: the words are centred in what is left above it.
  const body = c.h - labelsHeight(c.labels);
  const strip = ID_STRIP + head;
  const first = (body + strip - block) / 2 + 12;
  const tspans = (lines: readonly string[], y: number, step: number): string =>
    tspansAt(lines, c.w / 2, y, step);
  const last = first + (c.lines.length - 1) * LINE_H;
  // The description's first line sits one line, and the gap, under what comes before it.
  const under = last + kindH + blurbHeight(1);
  const ink = `fill="${esc(c.ink)}"`;
  return [
    `<text class="${c.done ? "card-label card-label-done" : "card-label"}" ${ink}>${tspans(c.lines, first, LINE_H)}</text>`,
    c.kind ? `<text class="card-kind" ${ink}>${tspans([c.kind], last + KIND_H, 0)}</text>` : "",
    said.length === 0
      ? ""
      : c.listed
        ? listMarkup(c.w, said, under, ink)
        : `<text class="card-blurb" ${ink}>${tspans(said, under, BLURB_H)}</text>`,
  ].join("");
}

/** A class's properties (T410): a rule under the name, then one a line, from the left. */
function listMarkup(w: number, items: readonly string[], under: number, ink: string): string {
  // The first item's baseline is under: one line above it is the gap under the name, and
  // 3 px lower clears the name's descenders.
  const rule = under - BLURB_H + 3;
  const lines = tspansAt(items, LIST_PAD, under, BLURB_H);
  return `<line class="card-rule" x1="${LIST_PAD - 4}" y1="${rule}" x2="${w - LIST_PAD + 4}" y2="${rule}"/><text class="card-blurb is-list" ${ink}>${lines}</text>`;
}

/** Lines of text one under the other, each at x, the first at y. */
function tspansAt(lines: readonly string[], x: number, y: number, step: number): string {
  return lines.map((line, i) => `<tspan x="${x}" y="${y + i * step}">${esc(line)}</tspan>`).join("");
}

/** From the card's left edge to where a list starts. */
const LIST_PAD = 12;

/**
 * What a pointer resting on a card reads: the whole label when the card cuts
 * it, then who added it, then the detail, which the card only marks with ≡.
 */
function tooltip(c: Card): string {
  const cut = c.lines.at(-1)?.endsWith("…") ?? false;
  const labels = c.labels?.map(chipText).join(" · ");
  return [cut ? cardName(c) : c.tip, labels, c.detail].filter(Boolean).join("\n");
}

/** About how wide a run of 10px text is: enough to size a chip without measuring it. */
const CHIP_CHAR_W = 5.9;
const CHIP_PAD = 5;
const CHIP_GAP = 4;
const CHIP_H = 14;

/**
 * The labels a card wears, as chips along its foot: as many as fit, the last
 * cut with … when it alone is too long, then "+N" for the ones left out. The
 * tooltip and the Detail tab name them all. Each chip says the label it stands
 * for, whole: the page filters by it when it is pressed.
 */
function labelsMarkup(c: Card): string {
  const labels = c.labels ?? [];
  if (labels.length === 0) return "";
  const left = 8 + inset(c) / 2;
  const right = c.w - 6 - inset(c) / 2;
  const top = c.h - labelsHeight(labels) + 2;
  const width = (text: string): number => Math.round(text.length * CHIP_CHAR_W + 2 * CHIP_PAD);
  const chips: string[] = [];
  let x = left;
  for (const [i, label] of labels.entries()) {
    const rest = labels.length - i - 1;
    const more = rest > 0 ? width(`+${rest}`) + CHIP_GAP : 0;
    let text = cardChipText(label);
    const room = right - x - more;
    if (width(text) > room) {
      // The first chip is cut to fit; a later one gives way to the count of those left out.
      if (i > 0) {
        chips.push(chip(x, top, `+${labels.length - i}`, { fill: "#FFFFFF", ink: "#3A424B" }));
        break;
      }
      const keep = Math.max(1, Math.floor((room - 2 * CHIP_PAD) / CHIP_CHAR_W) - 1);
      text = `${text.slice(0, keep)}…`;
    }
    chips.push(
      `<g class="card-chip" data-label="${esc(label)}">${chip(x, top, text, labelColours(label, c.tints))}</g>`,
    );
    x += width(text) + CHIP_GAP;
  }
  return `<g class="card-labels">${chips.join("")}</g>`;

  function chip(at: number, y: number, text: string, colours: { fill: string; ink: string }): string {
    const w = width(text);
    return `<rect class="card-label-chip" x="${at}" y="${y}" width="${w}" height="${CHIP_H}" rx="${CHIP_H / 2}" fill="${colours.fill}"/><text class="card-label-text" x="${at + w / 2}" y="${y + 10.5}" fill="${colours.ink}">${esc(text)}</text>`;
  }
}

/**
 * The marks share the strip of the id rather than the corners under the label,
 * where a long last line ran into them: ✓ just after the id, ≡ at the end, left
 * of the notes count when there is one. Who added the card is said by its
 * tooltip, not by a mark (S324).
 */
function doneX(c: Card): number {
  return Math.round(8 + inset(c) + c.id.length * 6.5 + 4);
}

function detailX(c: Card): number {
  return (c.notes > 0 ? c.w - 16 : c.w - 8) - inset(c);
}
