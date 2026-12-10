/**
 * The names of a board's bands, lifted over its cards (out of board-view.ts,
 * T259): on a timeline they sit on a strip of the board's own surface, the step
 * numbers across the top and the row names down the left, the frozen panes of
 * a sheet. A lane keeps its heading, on a strip of the lane's own colour.
 * This module says what is lifted and how much of the board the names then
 * cover, and holds them in view as the board scrolls, given what
 * board-view.ts reads of the board.
 */

import { doneLane, findFormat } from "../domain/formats.ts";
import { type Band, headingSlide, type Scene } from "../domain/layout/index.ts";
import { activityHead } from "../domain/render/svg.ts";
import type { Board } from "../domain/workspace.ts";
import { WORDS as ARCHIVE } from "./archive-words.ts";
import { ownLanes } from "./board-classes.ts";
import { scrolledOf } from "./board-scroll.ts";
import { svg } from "./dom.ts";
import { locale, t } from "./locale.ts";
import { textLength } from "./text-length.ts";

const LANE_HEAD = 38;
const LANE_HEAD_HINTED = 44;
/** What a story map's step numbers take more, once their activity's head and their step card show under them. */
const BACKBONE_H = 36;
/** What a lane heading keeps beside its name: the inset on the left and the count on the right. */
const LANE_COUNT_ROOM = 56;

/** How much of the top and of the left the frozen names cover, in scene units. */
export interface Frozen {
  top: number;
  left: number;
}

/** The heading of a lane: its name on a strip, where a subtitle would go, and its keys on a kanban. */
function laneHead(band: Band, index: number, texts: Iterable<Element>, keyed: boolean): SVGGElement {
  // The lane's name rides on a strip of the lane's own colour: what scrolls under it is hidden, not smeared.
  const head = svg("g", { class: "head band-lane", "data-band": index });
  head.append(
    svg("rect", {
      class: "heads-lane-strip",
      x: band.x,
      y: band.y,
      width: band.w,
      height: band.hint ? LANE_HEAD_HINTED : LANE_HEAD,
      rx: 10,
      // Folded, the whole band opens it, its heading too.
      ...(band.folded ? { "data-fold": band.id } : {}),
    }),
    ...texts,
  );
  // Where a subtitle would go, offered under the pointer: a double-click writes one.
  if (!band.hint && !band.folded) {
    const blank = svg("text", {
      class: "lane-hint-blank",
      x: band.x + 14,
      y: band.y + 37,
      "data-lane": band.id,
    });
    blank.textContent = t.addLaneHint;
    head.append(blank);
  }
  // On a kanban, a lane heading is a Tab stop: its keys rename, move, remove it, or add one beside it.
  // Folded, its button is the one stop: it says the name whole and the count, and opens it.
  const label = head.querySelector<SVGTextElement>("text.lane-label");
  if (label && keyed && !band.folded) {
    label.setAttribute("tabindex", "0");
    label.setAttribute("role", "button");
    label.setAttribute("aria-label", t.laneHeading(band.label, band.count ?? 0));
    label.setAttribute("aria-description", t.laneKeys);
  }
  return head;
}

/** The heading, with Archive… beside its count when its lane is the one archived from, open. */
function archivedFrom(head: SVGGElement, band: Band, archivable: string | undefined): SVGGElement {
  if (band.id === archivable && !band.folded)
    head.append(archiveButton(band, head.querySelector("text.lane-count")));
  return head;
}

/** What a count's left keeps clear of the button beside it: room for three digits. */
const BESIDE_COUNT = 30;

/** The button of a kanban's done column that archives its cards (T443), left of its count, shown as the fold is. */
function archiveButton(band: Band, count: SVGTextElement | null): SVGTextElement {
  const button = svg("text", {
    class: "lane-archive",
    "data-archive": band.id,
    role: "button",
    tabindex: 0,
    "aria-label": ARCHIVE[locale].button,
    x: Number(count?.getAttribute("x") ?? band.x + band.w) - BESIDE_COUNT,
    y: count?.getAttribute("y") ?? band.y,
  });
  const title = svg("title");
  title.textContent = ARCHIVE[locale].button;
  button.append("⤓", title);
  return button;
}

/** The name of a story map's lane is a Tab stop, as a kanban's: its keys rename, move, remove it, or add one (T363). */
function storyLaneHead(band: Band, texts: NodeListOf<SVGTextElement>): SVGTextElement[] {
  for (const label of texts) {
    if (!label.classList.contains("slice-label")) continue;
    label.setAttribute("tabindex", "0");
    label.setAttribute("role", "button");
    label.setAttribute("aria-label", t.storyLaneHeading(band.label, band.count ?? 0));
    label.setAttribute("aria-description", t.storyLaneKeys);
  }
  return [...texts];
}

/** A story map's lane's ground, as much of it as the frozen margin covers: its line of name runs on unbroken (T620). */
function marginGround(group: Element, left: number): Element[] {
  const ground = group.querySelector("rect.slice-head")?.cloneNode();
  if (!(ground instanceof Element) || !Number.isFinite(left)) return [];
  // Short of the margin's rule, which stays whole.
  ground.setAttribute("width", String(left - 1));
  return [ground];
}

/** Whether a group of the frozen headings names something, past the strip it lies on. */
const named = (group: Element): boolean => group.querySelector("text") !== null;

/** The corner of the frozen headings, over the rows' names and the step numbers that pass under it (T633). */
function corner(left: number, top: number): SVGGElement {
  const g = svg("g", { class: "heads-corner" });
  g.append(svg("rect", { class: "heads-strip", width: left, height: top }));
  return g;
}

/** Where the names lifted out of the bands go, from the bottom up. */
interface Lifted {
  heads: SVGGElement;
  lanes: SVGGElement;
  steps: SVGGElement;
  rows: SVGGElement;
}

/** What a band's names need besides it: where the margin ends, and what a kanban's lane heading offers. */
interface Around {
  left: number;
  keyed: boolean;
  archivable: string | undefined;
}

/** Lifts one band's names to where they stay in sight; the height a kanban's lane heading takes, else 0. */
function liftBand(group: Element, band: Band, index: number, into: Lifted, around: Around): number {
  switch (band.kind) {
    case "step":
      into.steps.append(...group.querySelectorAll("text"));
      return 0;
    // A story map's activity: its head over its steps, said once, shown once its band has scrolled away (T680).
    case "activity":
      if (band.folded !== true) into.steps.append(parsed(activityHead(band)));
      return 0;
    case "row":
      into.rows.append(...group.querySelectorAll("rect, text"));
      return 0;
    // A story map's lane: its name stays in the frozen margin, like a row's; its line runs on under the cards.
    case "slice":
      into.lanes.append(
        ...marginGround(group, around.left),
        ...storyLaneHead(band, group.querySelectorAll("text")),
      );
      return 0;
    case "lane":
      into.heads.append(
        archivedFrom(
          laneHead(band, index, group.querySelectorAll("text"), around.keyed),
          band,
          around.archivable,
        ),
      );
      return band.hint ? LANE_HEAD_HINTED : LANE_HEAD;
    default:
      return 0;
  }
}

/** Lifts each band's names; the height the kanban's lane headings take. */
function liftBands(bands: SVGGElement, scene: Scene, into: Lifted, around: Around): number {
  let laneTop = 0;
  bands.querySelectorAll(":scope > g.band").forEach((group, index) => {
    const band = scene.bands[index];
    if (band) laneTop = Math.max(laneTop, liftBand(group, band, index, into, around));
  });
  return laneTop;
}

/**
 * Takes the names out of `bands`, behind the cards, up to `heads`, the layer
 * over them, for `board`: its own lanes are reached by the keyboard, and its done column
 * offers Archive… (T443).
 */
export function liftHeadings(
  heads: SVGGElement,
  bands: SVGGElement,
  scene: Scene,
  board: Board | undefined,
): Frozen {
  const keyed = ownLanes(board ? findFormat(board.format) : undefined);
  const archivable = board && doneLane(board);
  heads.replaceChildren();
  // From the bottom up (T633): the margin and a story map's lanes, whose names run across the board; the step
  // numbers, over those names as they scroll up; the rows' names; the corner, over all that passes it.
  const lanes = svg("g", { class: "heads-rows heads-lanes" });
  const steps = svg("g", { class: "heads-steps" });
  const rows = svg("g", { class: "heads-rows" });
  const top = Math.min(...scene.bands.filter((b) => b.kind === "row").map((b) => b.y));
  // The margin ends where the first step starts, or a folded activity's band, which stands for its steps (T416).
  const stepping = (b: Band) => b.kind === "step" || (b.kind === "activity" && b.folded === true);
  const left = Math.min(...scene.bands.filter(stepping).map((b) => b.x));
  if (Number.isFinite(top))
    steps.append(svg("rect", { class: "heads-strip", width: scene.width, height: top }));
  if (Number.isFinite(top) && scene.backbone !== undefined)
    steps.append(
      svg("rect", {
        class: "heads-strip heads-backbone-strip",
        width: scene.width,
        height: top + BACKBONE_H,
      }),
    );
  if (Number.isFinite(left))
    lanes.append(svg("rect", { class: "heads-strip", width: left, height: scene.height }));
  const laneTop = liftBands(bands, scene, { heads, lanes, steps, rows }, { left, keyed, archivable });
  // The margin is drawn where it names something: a row or a lane; the corner with it, over the step numbers.
  const margin = named(lanes) || named(rows);
  if (margin) heads.append(lanes);
  if (steps.childElementCount > 1) heads.append(steps);
  if (named(rows)) heads.append(rows);
  if (margin && Number.isFinite(top)) heads.append(corner(left, top));
  return { top: Number.isFinite(top) ? top : laneTop, left: Number.isFinite(left) ? left : 0 };
}

/** A piece of the board's own markup, as an element of the headings. */
function parsed(markup: string): Element {
  const g = svg("g", {});
  g.innerHTML = markup;
  return g.firstElementChild ?? g;
}

/** What holding the headings in view reads of the board: where it is scrolled, and what is in the human's hand. */
export interface Held {
  heads: SVGGElement;
  scroll: HTMLElement;
  zoom: number;
  scene: Scene;
  frozen: Frozen;
  /** The lanes are the board's own, as a kanban's: their headings come down with the scroll. */
  ownLanes: boolean;
  timeline: boolean;
  /** Read the scroll on the board itself: a pointer's hit, out of any paint. */
  live?: boolean;
  /** The lane and the step in the human's hand, carried sideways by so much. */
  lane?: { lane: string; dx: number };
  step?: { from: number; dx: number };
}

/**
 * Keeps the names of rows, steps and lanes on screen while the board scrolls
 * under them, as the frozen headings of a sheet: the reader never has to
 * remember which row is which.
 */
export function holdInView(at: Held): void {
  const { heads, scroll, zoom, scene, frozen } = at;
  const scrolled = scrolledOf(scroll, zoom);
  const sx = scrolled.left / zoom;
  const sy = scrolled.top / zoom;
  const steps = heads.querySelector(".heads-steps");
  steps?.setAttribute("transform", `translate(0 ${sy})`);
  // On a story map, once the activities have scrolled under the numbers, each activity's head is over its steps, each
  // step's card under its number (T680).
  const backbone = scene.backbone !== undefined && sy > scene.backbone - frozen.top;
  steps?.classList.toggle("shows-backbone", backbone);
  // The corner as tall as the strip of the steps, with their activities and step cards once scrolled (T633).
  heads
    .querySelector(".heads-corner rect")
    ?.setAttribute("height", String(frozen.top + (backbone ? BACKBONE_H : 0)));
  holdSteps(at);
  holdActivities(heads, sx + frozen.left);
  for (const rows of heads.querySelectorAll(".heads-rows"))
    rows.setAttribute("transform", `translate(${sx} 0)`);
  heads.querySelector(".heads-corner")?.setAttribute("transform", `translate(${sx} ${sy})`);
  for (const head of heads.querySelectorAll<SVGGElement>("g.head")) {
    const band = scene.bands[Number(head.dataset.band)];
    if (band?.kind === "lane") holdLane(at, head, band, sx);
  }
  // A card the keyboard or a search brings into view lands clear of the frozen names, never under them.
  scroll.style.scrollPaddingTop = `${(frozen.top + (backbone ? BACKBONE_H : 0)) * zoom + 8}px`;
  scroll.style.scrollPaddingLeft = `${frozen.left * zoom + 8}px`;
}

/** What an activity's head keeps at its right for its tally and its chevron, past its name. */
const ACTIVITY_END_ROOM = 104;

/**
 * An activity's name follows a sideways scroll, short of its tally at its right end (T680): drawn once over its
 * steps, it would else pass under the corner while its steps are still in sight.
 */
function holdActivities(heads: SVGGElement, left: number): void {
  for (const head of heads.querySelectorAll<SVGGElement>(".heads-steps g.heads-activity")) {
    const name = head.querySelector<SVGTextElement>("text.heads-activity-label");
    if (!name) continue;
    const span = { x: Number(head.dataset.x), w: Number(head.dataset.w) };
    const slide = headingSlide(span, left, textLength(name) + ACTIVITY_END_ROOM);
    if (slide > 0) name.setAttribute("transform", `translate(${slide} 0)`);
    else name.removeAttribute("transform");
  }
}

/** The step in the human's hand stays there, its number and its captions, whatever is painted meanwhile. */
function holdSteps({ heads, step }: Held): void {
  for (const label of heads.querySelectorAll<SVGTextElement>(".heads-steps text")) {
    const inHand = step !== undefined && label.dataset.col === String(step.from);
    label.classList.toggle("is-dragging", inHand);
    if (inHand) label.setAttribute("transform", `translate(${step.dx} 0)`);
    else label.removeAttribute("transform");
  }
}

/** A lane's heading goes down to its last card at most; in the human's hand it stays there, whatever is painted meanwhile. */
function holdLane(at: Held, head: SVGGElement, band: Band, sx: number): void {
  const inHand = at.lane !== undefined && at.lane.lane === band.id;
  head.classList.toggle("is-dragging", inHand);
  head.setAttribute("transform", `translate(${inHand ? at.lane?.dx : 0} ${headDrop(at, band)})`);
  // Its name and what it stands for follow a sideways scroll too, short of the count at its right end.
  const words = [
    ...head.querySelectorAll<SVGTextElement>("text.lane-label:not(.is-upright), text.lane-hint"),
  ];
  const room = Math.max(0, ...words.map(textLength)) + LANE_COUNT_ROOM;
  const slide = headingSlide(band, sx, room);
  for (const text of words) {
    if (slide > 0) text.setAttribute("transform", `translate(${slide} 0)`);
    else text.removeAttribute("transform");
  }
}

/** How far the board is scrolled down: as kept while painting; read on it for a pointer, which comes before the scroll is told. */
const topOf = (at: Held): number => (at.live ? at.scroll.scrollTop : scrolledOf(at.scroll, at.zoom).top);

/** How far a lane's heading has come down with the scroll: it never leaves its own lane. */
function headDrop(at: Held, band: { y: number; h: number }): number {
  return Math.max(0, Math.min(topOf(at) / at.zoom - band.y, band.h - 56));
}

/** How far the headings came down with the scroll, step numbers or kanban headings: what is offered there comes down too. */
export function headingsDrop(at: Held): number {
  if (at.timeline) return topOf(at) / at.zoom;
  // The headings of a kanban come down together: the first says how far.
  const first = at.scene.bands.find((band) => band.kind === "lane");
  return first && at.ownLanes ? headDrop(at, first) : 0;
}
