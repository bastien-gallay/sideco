/**
 * What a card carried by the pointer and let go asks for: a move to the step,
 * the cell or the lane it was let go on; on a diagram, the point it was let go
 * at, `to`, its top left corner (S344). Undefined where it already is, or where
 * it was let go on nothing. `sendDrop` sends it, or carries the cards chosen
 * with it (T341).
 */

import type { Command } from "../domain/commands.ts";
import { findFormat } from "../domain/formats.ts";
import { framedDrop, placeCommand } from "../domain/frame-drop.ts";
import { layoutBoard, type Scene, type Target } from "../domain/layout/index.ts";
import { orderStep } from "../domain/placement.ts";
import { storyMapDrop, storyMapKey } from "../domain/story-gestures.ts";
import { cellDrop } from "../domain/story-moves.ts";
import { type Board, findElement } from "../domain/workspace.ts";
import { carryChosen } from "./chosen-more.ts";
import { foldDrop, inPlace, outAtFoot } from "./fold-attach.ts";
import { seen } from "./lane-fold.ts";
import { locale, t } from "./locale.ts";
import { send, sendTogether } from "./store.ts";
import { markVia } from "./usage.ts";
import { type Direction, keyMove } from "./view.ts";

export function dropCommand(
  board: Board,
  id: string,
  target: Target,
  to: { x: number; y: number; span?: number },
): Command | undefined {
  const element = board.elements.find((e) => e.id === id);
  if (element && findFormat(board.format)?.layout === "graph")
    return placeCommand(board, [{ id, ...to }], to.span);
  const story = element && storyMapDrop(board, element, target);
  if (story) return story.command;
  // Into another step, or to another place in its own cell, or into another lane of a story map (T363).
  if (element && target.kind === "cell" && target.type === element.type)
    return cellDrop(board, element, target);
  if (element && target.kind === "cell" && target.col !== element.col)
    return { kind: "move", board: board.id, id, col: target.col };
  if (element && target.kind === "slot")
    return { kind: "move", board: board.id, id, lane: target.lane, before: target.before };
  if (element && target.kind === "order") return { kind: "move", board: board.id, id, before: target.before };
  return undefined;
}

/** A card let go: one of several chosen, on a lane, takes them all there (T341); else its own move, if any. */
export function sendDrop(
  board: Board,
  id: string,
  target: Target,
  to: { x: number; y: number; span?: number },
) {
  markVia("drag");
  if (target.kind === "slot" && carryChosen(board, id, target.lane, target.before)) return;
  const command = dropCommand(board, id, target, to);
  if (command && !inPlace(board, command)) void sendMoved(board, command);
}

/**
 * Sends a move, with what it changes in a folded kanban: put inside a block, the card is attached to its
 * story, taken out, detached (T480). One gesture, one Undo.
 */
export function sendMoved(board: Board | undefined, command: Command): ReturnType<typeof send> {
  const commands = board ? [...foldDrop(board, command)].flatMap((c) => framedPlace(board, c)) : [command];
  // One command may be another than the one asked: a frame's place carries its cards (T488).
  return commands.length > 1 ? sendTogether(commands) : send(commands[0] ?? command);
}

/**
 * A card put on a diagram, by the mouse or the keyboard: the frame it was put in, or out of, says its
 * parent, and a frame carries its cards (T488); read on the scene the reader saw.
 */
function framedPlace(board: Board, command: Command): Command[] {
  const [spot] = command.kind === "place" && command.cards.length === 1 ? command.cards : [];
  if (!spot || command.kind !== "place") return [command];
  const scene = layoutBoard(board, locale, seen(board, command.span));
  return framedDrop(board, scene, spot.id, { x: spot.x, y: spot.y, span: command.span });
}

/** How far Shift and an arrow carry a card of a diagram: half the gap between two cards. */
const NUDGE = 16;
const NUDGES: Record<Direction, [number, number]> = {
  left: [-NUDGE, 0],
  right: [NUDGE, 0],
  up: [0, -NUDGE],
  down: [0, NUDGE],
};

/** What Shift and an arrow ask for: a move on a board of rows and columns; on a diagram, a place. */
export function keyCommand(board: Board, scene: Scene, id: string, direction: Direction, span?: number) {
  const el = findElement(board, id);
  const story = el && storyMapKey(board, el, direction);
  if (story) return story.command;
  const format = findFormat(board.format);
  if (format?.layout === "sequence") return orderStep(board, format, id, direction);
  // Folded, the last task of a lane's last block goes out at its foot (T481).
  if (findFormat(board.format)?.layout !== "graph")
    return keyMove(board, id, direction) ?? (direction === "down" ? outAtFoot(board, id) : undefined);
  return keyPlace(board, scene, id, direction, span);
}

/** Shift and an arrow on a card of a diagram: a little that way, and the diagram goes Snap (S344). */
function keyPlace(board: Board, scene: Scene, id: string, direction: Direction, span?: number) {
  const card = scene.cards.find((c) => c.id === id);
  const [dx, dy] = NUDGES[direction];
  return card && dropCommand(board, id, { kind: "none" }, { x: card.x + dx, y: card.y + dy, span });
}

/** Where a move sends a card, in words for the ear: a step, a lane, or a point of a diagram. */
export function whereTo(command: Command, scene: Scene): string | undefined {
  if (command.kind === "place") return command.cards.map((spot) => `${spot.x}, ${spot.y}`).join("; ");
  // An activity, with its steps (T416): the step it now starts at.
  if (command.kind === "move-column") return t.step(command.to);
  if (command.kind !== "move") return undefined;
  if (command.col !== undefined) return t.step(command.col);
  return scene.bands.find((band) => band.kind === "lane" && band.id === command.lane)?.label;
}

/** The Snap switch of a diagram: on, its cards stay where the page shows them, `span` wide. */
export function snapCommand(board: Board, on: boolean, span?: number): Command {
  return { kind: "placing", board: board.id, byHand: on, ...(span ? { span: Math.round(span) } : {}) };
}
