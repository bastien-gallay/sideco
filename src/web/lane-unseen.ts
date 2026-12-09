/**
 * The cards of a column that are out of view (S306): a column that scrolls
 * alone has cards above and below its window. Here they are counted to the
 * reader, under its heading and at its foot; pressed, a count scrolls the
 * column by most of a window.
 */
import { findFormat, laneName } from "../domain/formats.ts";
import type { Locale } from "../domain/i18n.ts";
import type { Board } from "../domain/workspace.ts";
import { h } from "./dom.ts";
import { laneSeen, scrollLane, settleWindow } from "./lane-scroll.ts";
import { locale } from "./locale.ts";

const WORDS: Record<
  Locale,
  { higher: (cards: number, lane: string) => string; lower: (cards: number, lane: string) => string }
> = {
  en: {
    higher: (cards, lane) => `${cards} card${cards > 1 ? "s" : ""} higher in ${lane}`,
    lower: (cards, lane) => `${cards} card${cards > 1 ? "s" : ""} lower in ${lane}`,
  },
  fr: {
    higher: (cards, lane) => `${cards} carte${cards > 1 ? "s" : ""} plus haut dans ${lane}`,
    lower: (cards, lane) => `${cards} carte${cards > 1 ? "s" : ""} plus bas dans ${lane}`,
  },
};
const w = WORDS[locale];

const SIDES = ["above", "below"] as const;
type Side = (typeof SIDES)[number];

/** How much of its window a count pressed scrolls a column by: not all of it, so the reader keeps their place. */
const MOST_OF = 0.8;

const layer = h("div", { class: "unseen" });
/** The counts drawn, by lane and side: kept from one drawing to the next, so the keyboard stays on the one pressed. */
const chips = new Map<string, HTMLButtonElement>();
let shown: Board | undefined;
let listening: HTMLElement | undefined;
/** Draws the counts again: before the next paint, for a scroll; or just after it, for a painting or a size. */
let later: (afterPaint?: boolean) => void = () => {};

/** A column that counts what it hides, measured: its lane, what it hides on which sides, where it is, its zoom. */
interface Measured {
  lane: string;
  shows: NonNullable<ReturnType<typeof laneSeen>>;
  sides: Side[];
  name: string;
  box: DOMRect;
  zoom: number;
}

/** The count of one side of a column, drawn anew or brought up to date, where the column was measured on screen. */
function chip(side: Side, { lane, shows, name, box, zoom }: Measured, canvas: DOMRect): string {
  const key = `${lane}|${side}`;
  const cards = shows[side];
  const button = chips.get(key) ?? h("button", { type: "button" });
  if (!chips.has(key)) {
    chips.set(key, button);
    layer.append(button);
  }
  const said = (side === "above" ? w.higher : w.lower)(cards, name);
  // Under the heading of the column, or at its foot: the room the layout keeps for it.
  const top = side === "above" ? box.top + 46 * zoom : box.bottom - 30 * zoom;
  button.className = `unseen-chip is-${side}`;
  button.style.cssText = `left: ${box.left + box.width / 2 - canvas.left}px; top: ${top - canvas.top}px`;
  button.setAttribute("aria-label", said);
  button.title = said;
  button.textContent = `${side === "above" ? "↑" : "↓"} ${cards}`;
  button.onclick = () => scrollLane(lane, (side === "above" ? -MOST_OF : MOST_OF) * shows.room);
  return key;
}

/** Draws the counts of every column that says cards are out of view; the keys of those drawn. */
function counts(canvas: HTMLElement, scroll: HTMLElement, board: Board): Set<string> {
  const kept = new Set<string>();
  const format = findFormat(board.format);
  const canvasBox = canvas.getBoundingClientRect();
  // A column says what is out of view only where it scrolls alone: a kanban's, a retro's, on screen.
  // Every column measured first, every count written after: one layout, not one a column (T629).
  const measured = [...scroll.querySelectorAll<SVGRectElement>("rect.lane-bg[data-lane-box]")].flatMap(
    (column): Measured[] => {
      const lane = column.dataset.laneBox ?? "";
      const shows = laneSeen(lane);
      const sides = SIDES.filter((side) => (shows?.[side] ?? 0) > 0);
      if (!shows || sides.length === 0) return [];
      const box = column.getBoundingClientRect();
      const zoom = box.height / (Number(column.getAttribute("height")) || box.height);
      return [{ lane, shows, sides, name: laneName(format, board, lane, locale), box, zoom }];
    },
  );
  for (const m of measured) for (const side of m.sides) kept.add(chip(side, m, canvasBox));
  return kept;
}

function draw(canvas: HTMLElement): void {
  const scroll = canvas.querySelector<HTMLElement>(".canvas-scroll");
  const kept = shown && scroll && !canvas.hidden ? counts(canvas, scroll, shown) : new Set<string>();
  for (const [key, button] of chips) {
    if (kept.has(key)) continue;
    button.remove();
    chips.delete(key);
  }
  settleWindow();
}

/**
 * Follows the scroll and the size of what scrolls: one drawing a frame, whatever asks for it. A scroll is drawn
 * before the frame is painted, so the counts move with their columns. A size or a painting is drawn just after,
 * where the page is still laid out: a panel opening eases the board's width and paints it at each frame, and
 * measuring the columns before the paint laid it out again each time (T629).
 */
function follow(canvas: HTMLElement, scroll: HTMLElement): void {
  listening = scroll;
  let waiting = false;
  const drawn = (): void => {
    waiting = false;
    draw(canvas);
  };
  later = (afterPaint = false): void => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(afterPaint ? () => setTimeout(drawn) : drawn);
  };
  scroll.addEventListener("scroll", () => later(), { passive: true });
  new ResizeObserver(() => later(true)).observe(scroll);
}

/** Counts again what is out of sight; call it once the board is painted. It follows the scroll by itself. */
export function paintUnseen(canvas: HTMLElement, board: Board | undefined): void {
  // Another board, or none: the counts of the one left go at once, not a frame after this one is shown.
  if (board?.id !== shown?.id) {
    for (const button of chips.values()) button.remove();
    chips.clear();
  }
  shown = board;
  const scroll = canvas.querySelector<HTMLElement>(".canvas-scroll");
  // The board is mounted once: what scrolls is the same for the life of the page.
  if (scroll && listening !== scroll) follow(canvas, scroll);
  if (layer.parentElement !== canvas) canvas.append(layer);
  // The cards are where the painting put them once it has settled.
  later(true);
}
