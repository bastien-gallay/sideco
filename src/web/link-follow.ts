/**
 * O on a card follows its links (T339): the keyboard goes to a card linked to it, whichever way the link
 * points; O again, on that card, goes on to the next link of the first, round; Shift+O comes back to it.
 * A card chosen goes along, as with the arrows.
 */
import type { Board } from "../domain/workspace.ts";
import { bringCard, cardNode } from "./lane-scroll.ts";
import { currentBoard, state } from "./store.ts";

/** The card the following started from, and which of its links the keyboard is on. */
let trail: { from: string; at: number } | undefined;

/** The cards linked to this one, either way, each once. */
function linkedTo(board: Board, id: string): string[] {
  const ends = board.edges.flatMap((e) => (e.src === id ? [e.dst] : e.dst === id ? [e.src] : []));
  return [...new Set(ends)];
}

/** Where O goes from the card, and the trail it leaves. */
function step(board: Board, on: string): string | undefined {
  const still = trail !== undefined && linkedTo(board, trail.from)[trail.at] === on;
  const from = still && trail ? trail.from : on;
  const links = linkedTo(board, from);
  if (links.length === 0) return undefined;
  const at = still && trail ? (trail.at + 1) % links.length : 0;
  trail = { from, at };
  return links[at];
}

/** Shift+O: back to the card the following started from, from it or a card linked to it, on this board. */
function back(board: Board, on: string): string | undefined {
  const from = trail?.from;
  if (from === undefined || !board.elements.some((e) => e.id === from)) return undefined;
  return from === on || linkedTo(board, from).includes(on) ? from : undefined;
}

function go(id: string): void {
  if (state.selected && !state.linking) state.selected = id;
  // Its column brought to it: a card scrolled out of its window is drawn at the next painting.
  bringCard(id);
  requestAnimationFrame(() => {
    const g = cardNode(id);
    g?.focus({ preventScroll: true });
    g?.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
}

document.addEventListener(
  "keydown",
  (event) => {
    if ((event.key !== "o" && event.key !== "O") || event.ctrlKey || event.metaKey || event.altKey) return;
    const on = (event.target as Element | null)?.closest?.<SVGGElement>("g.card")?.dataset.id;
    const board = currentBoard();
    if (!on || !board || event.repeat || document.querySelector("dialog[open]")) return;
    const next = event.shiftKey ? back(board, on) : step(board, on);
    if (event.shiftKey) trail = undefined;
    if (!next) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    go(next);
  },
  true,
);
