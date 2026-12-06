/**
 * A card let go on a diagram with frames (T488, S456): its place, and its parent
 * as the frame it was let go in says. In a frame that can hold it, it is attached
 * to it; out of its own frame, detached; as a part of a story is (T455). A frame
 * let go carries its cards by as much: it has no place but theirs. The commands
 * of one gesture go together, so one Undo takes them all back. The mouse and the
 * keyboard put a card alike: card-drop.ts sends each place of one card through it.
 */
import type { Command } from "./commands.ts";
import type { Card, Scene } from "./layout/scene.ts";

import { frames, framesOf } from "./parent.ts";
import { type Board, findElement } from "./workspace.ts";

/** A card's top left corner on a diagram. */
export type Spot = { id: string; x: number; y: number };

/** A place on a diagram: each card's top left corner, whole and on the board; `span` the width it was seen at. */
export function placeCommand(board: Board, spots: readonly Spot[], span?: number): Command {
  const cards = spots.map((s) => ({
    id: s.id,
    x: Math.max(0, Math.round(s.x)),
    y: Math.max(0, Math.round(s.y)),
  }));
  return { kind: "place", board: board.id, cards, ...(span ? { span: Math.round(span) } : {}) };
}

/**
 * The commands of a card put with its top left corner at `to`, on the scene the reader saw; `span`, the
 * width that scene was laid out to, pins the other cards where they were seen as the diagram goes by hand.
 */
export function framedDrop(
  board: Board,
  scene: Scene,
  id: string,
  to: { x: number; y: number; span?: number },
): Command[] {
  const el = findElement(board, id);
  const drawn = scene.cards.find((c) => c.id === id);
  const inside = carried(board, scene, id);
  // A frame carries its cards by as much: it has no place but theirs.
  if (drawn && inside.length > 0) {
    const [dx, dy] = [to.x - drawn.x, to.y - drawn.y];
    const cards = inside.map((c) => ({ id: c.id, x: c.x + dx, y: c.y + dy }));
    return [placeCommand(board, [{ ...to, id }, ...cards], to.span)];
  }
  const place = placeCommand(board, [{ ...to, id }], to.span);
  if (!el || !drawn) return [place];
  const centre = { x: to.x + drawn.w / 2, y: to.y + drawn.h / 2 };
  // Any card that can hold it, a frame already or one with no card yet.
  const into = scene.cards.find(
    (c) => c.id !== id && contains(c, centre) && frames(board, findElement(board, c.id), el),
  );
  const own = [...framesOf(board)].find(([, cards]) => cards.includes(el))?.[0];
  const parent: Command | undefined =
    into && into.id !== own?.id
      ? { kind: "attach", board: board.id, id, parent: into.id }
      : !into && own
        ? { kind: "detach", board: board.id, id }
        : undefined;
  if (!parent) return [place];
  if (!own) return [place, parent];
  // Out of its frame, its parent changes first, where it stands: a frame it empties is pinned where it was seen
  // (T493). On a diagram not yet by hand, every card is pinned where it was seen first: laid out again without
  // it, the others would move.
  if (board.byHand) return [parent, place];
  const span = to.span === undefined ? {} : { span: Math.round(to.span) };
  return [{ kind: "placing", board: board.id, byHand: true, ...span }, parent, place];
}

/** The cards a frame carries, where the scene draws them; none for a card that is no frame (T488, T492). */
export function carried(board: Board, scene: Scene, id: string): Spot[] {
  const el = findElement(board, id);
  const inside = el && scene.cards.find((c) => c.id === id)?.frame ? framesOf(board).get(el) : undefined;
  return (inside ?? []).flatMap((e) => {
    const c = scene.cards.find((k) => k.id === e.id && !k.frame);
    return c ? [{ id: e.id, x: c.x, y: c.y }] : [];
  });
}

/** Whether a point is inside a card's box. */
const contains = (c: Card, p: { x: number; y: number }): boolean =>
  p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h;
