/**
 * The checks a command passes before it becomes events: the board, the format,
 * the element, the note or the lane it names must be there, or the
 * command is refused with a message that says which one is missing.
 */
import { CommandError } from "./commands.ts";
import { addsLanes, type Format, findFormat, lanesOf, laneWord } from "./formats.ts";
import type { Edge } from "./model.ts";
import { type Board, type Element, findElement, type Note, type Workspace } from "./workspace.ts";

export function noBoard(ws: Workspace, id: string): CommandError {
  const known = ws.boards.map((b) => b.id).join(", ") || "none yet";
  return new CommandError(`no board "${id}" (boards: ${known})`);
}

export function refuse(value: unknown, field: string, format: Format, why: string): void {
  if (value !== undefined) throw new CommandError(`${format.name.en} boards take no \`${field}\`: ${why}`);
}

export function requireFormat(id: string): Format {
  const format = findFormat(id);
  if (!format) throw new CommandError(`unknown format "${id}"`);
  return format;
}

export function requireElement(board: Board, id: string): Element {
  const el = findElement(board, id);
  if (!el) throw new CommandError(`no card ${id} on "${board.id}"`);
  return el;
}

/**
 * The link from `src` to `dst`, as it runs; `eitherWay`, also one with no direction laid the other way round,
 * under the pair it keeps. Refused where none is.
 */
export function requireLink(board: Board, src: string, dst: string, eitherWay = false): Edge {
  const link =
    board.edges.find((e) => e.src === src && e.dst === dst) ??
    (eitherWay ? board.edges.find((e) => e.undirected && e.src === dst && e.dst === src) : undefined);
  if (!link) throw new CommandError(`no link ${src} → ${dst} on "${board.id}"`);
  return link;
}

/** Refused off a diagram, a board whose cards its links place: `why` says what the board does not have. */
export function requireDiagram(format: Format, why: string): void {
  if (format.layout !== "graph") throw new CommandError(`${format.name.en} boards ${why}`);
}

export function requireNote(board: Board, id: string): Note {
  const note = board.notes.find((n) => n.id === id);
  if (!note) throw new CommandError(`no note ${id} on "${board.id}"`);
  return note;
}

export function requireLane(board: Board, format: Format, lane: string): string {
  const lanes = lanesOf(board);
  if (!lanes.includes(lane)) {
    const word = laneWord(format);
    throw new CommandError(`${format.name.en} has no ${word} "${lane}" (${word}s: ${lanes.join(", ")})`);
  }
  return lane;
}
export function requireOwnLanes(format: Format, verb: string): void {
  if (!addsLanes(format))
    throw new CommandError(
      `${format.name.en} boards have no ${laneWord(format)}s to ${verb}: their workshop sets them`,
    );
}
