/**
 * O on a card follows its links (T339): the keyboard goes to a card linked to it, whichever way the link
 * points; O again, on that card, goes on to the next link of the first, round; Shift+O comes back to it.
 * A card chosen goes along, as with the arrows.
 */
import type { Board } from "../domain/workspace.ts";
import { onCardKey } from "./card-key.ts";
import { bringCard, cardNode } from "./lane-scroll.ts";
import { changed, currentBoard, state } from "./store.ts";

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
  const to = (): void => {
    const g = cardNode(id);
    g?.focus({ preventScroll: true });
    g?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  // Drawn, it takes the keyboard at once; else its lane is brought, then its cards drawn: two paintings.
  if (cardNode(id)) {
    changed();
    to();
  } else {
    bringCard(id);
    requestAnimationFrame(() => requestAnimationFrame(to));
  }
}

onCardKey("o", (event, on) => {
  const board = currentBoard();
  const next = board && (event.shiftKey ? back(board, on) : step(board, on));
  if (!next) return false;
  if (event.shiftKey) trail = undefined;
  go(next);
  return true;
});
