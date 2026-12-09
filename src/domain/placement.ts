/**
 * Where a card goes: the place a new card takes, beside a card or in its kind's
 * home, and where a move sends one. Read by `decide`; nothing here changes the board.
 */
import { lastColumn } from "./columns.ts";
import { type Command, CommandError } from "./commands.ts";
import type { BoardEvent } from "./events.ts";
import { drawnAsArrow, type ElementType, type Format, lanesOf } from "./formats.ts";
import { refuse, requireElement, requireLane } from "./guards.ts";
import { laneAmong } from "./story-lanes.ts";
import { type Board, type Element, findElement } from "./workspace.ts";

/** A new card goes before `anchor` only if they share a cell: a lane, or a column and a row. */
export function besideIn(
  format: Format,
  anchor: Element,
  place: { type: string; col: number; lane: string },
): void {
  switch (format.layout) {
    case "timeline":
      if (anchor.type !== place.type)
        throw new CommandError(`${anchor.id} is a ${anchor.type}, not a ${place.type}`);
      if (anchor.col !== place.col) throw new CommandError(`${anchor.id} is not in column ${place.col}`);
      return;
    case "columns":
      if (anchor.lane !== place.lane) throw new CommandError(`${anchor.id} is not in column "${place.lane}"`);
      return;
    case "graph":
      throw new CommandError(`${format.name.en} boards place cards from their links; link or unlink instead`);
    // A card added to a sequence goes last; a move then takes it before another (T598).
    case "sequence":
      throw new CommandError(
        `${format.name.en} boards add a card last: move it then, before another (move ID --before ID)`,
      );
  }
}

export function placeNew(
  board: Board,
  format: Format,
  type: ElementType,
  cmd: { col?: number; lane?: string },
): { col: number; lane: string } {
  switch (format.layout) {
    case "timeline":
      return {
        col: cmd.col ?? lastColumn(board) + 1,
        lane: laneGiven(board, format, type.id, cmd.lane) ?? "",
      };
    case "columns":
      refuse(cmd.col, "col", format, "cards are placed by column (--lane)");
      return { col: 1, lane: requireLane(board, format, cmd.lane ?? homeOf(board, type)) };
    case "graph":
    case "sequence":
      refuse(cmd.col, "col", format, "positions follow the links");
      refuse(cmd.lane, "lane", format, "positions follow the links");
      return { col: 1, lane: "" };
  }
}

export type Moved = Extract<BoardEvent, { event: "ElementMoved" }>;

export function move(board: Board, format: Format, cmd: Extract<Command, { kind: "move" }>): Moved {
  const el = requireElement(board, cmd.id);
  switch (format.layout) {
    case "timeline":
      return moveInTimeline(board, format, el, cmd);
    case "columns": {
      refuse(cmd.col, "col", format, "cards move between columns (--lane)");
      const lane = requireLane(board, format, cmd.lane ?? el.lane);
      const anchor = anchorOf(board, el, cmd.before);
      if (anchor && anchor.lane !== lane) throw new CommandError(`${anchor.id} is not in column "${lane}"`);
      return { event: "ElementMoved", board: board.id, id: el.id, col: el.col, lane, before: cmd.before };
    }
    case "graph":
      throw new CommandError(`${format.name.en} boards place cards from their links; link or unlink instead`);
    case "sequence":
      return moveInSequence(board, format, el, cmd);
  }
}

/**
 * Whether a move leaves the card where it is: same lane and column, and the same
 * card after it in its cell (none, when it is sent to the end and already last).
 * A cell is a lane of a kanban, whatever the types; a column and a type row of a timeline.
 */
export function stays(board: Board, format: Format, moved: Moved): boolean {
  const el = findElement(board, moved.id);
  if (!el || el.lane !== moved.lane || el.col !== moved.col) return false;
  const cell = board.elements.filter(
    (other) => other.lane === el.lane && other.col === el.col && sameRow(format, other.type, el.type),
  );
  return cell[cell.indexOf(el) + 1]?.id === moved.before;
}

/** Two cards of one cell share its row too: on a timeline, their type; on a sequence, a message or a participant. */
export function sameRow(format: Format, a: string, b: string): boolean {
  if (format.layout === "timeline") return a === b;
  if (format.layout === "sequence") return drawnAsArrow(format, a) === drawnAsArrow(format, b);
  return true;
}

/**
 * A message before another, taking its row; a participant before another, taking its column; with no card to go
 * before, last of its own (T598). The order of the cards is a sequence's only place: it takes no column nor lane.
 */
function moveInSequence(
  board: Board,
  format: Format,
  el: Element,
  cmd: Extract<Command, { kind: "move" }>,
): Moved {
  const why = "a card moves before another (--before)";
  refuse(cmd.col, "col", format, why);
  refuse(cmd.lane, "lane", format, why);
  const anchor = anchorOf(board, el, cmd.before);
  if (anchor && !sameRow(format, anchor.type, el.type))
    throw new CommandError(
      drawnAsArrow(format, el.type)
        ? `${anchor.id} is not a message, like ${el.id}`
        : `${anchor.id} is a message, not a participant like ${el.id}`,
    );
  return {
    event: "ElementMoved",
    board: board.id,
    id: el.id,
    col: el.col,
    lane: el.lane,
    before: anchor?.id,
  };
}

/** The card a move goes before, if one is said: never the moved card itself. */
function anchorOf(board: Board, el: Element, before: string | undefined): Element | undefined {
  const anchor = before === undefined ? undefined : requireElement(board, before);
  if (anchor?.id === el.id) throw new CommandError(`${el.id} cannot be placed before itself`);
  return anchor;
}

/** Where a card goes when no lane is said: its kind's home, when the board has it, else the first lane. */
function homeOf(board: Board, type: ElementType): string {
  const lanes = lanesOf(board);
  return type.home && lanes.includes(type.home) ? type.home : (lanes[0] ?? "");
}

/**
 * To a column, last in its cell; or before a card of that cell, which says the
 * column when none is named. A cell is a column and a row: the cards of one type.
 */
function moveInTimeline(
  board: Board,
  format: Format,
  el: Element,
  cmd: Extract<Command, { kind: "move" }>,
): Moved {
  const anchor = anchorOf(board, el, cmd.before);
  const given = laneGiven(board, format, el.type, cmd.lane);
  // A story sent to a lane keeps its column; before a card, it takes that card's cell.
  const col = cmd.col ?? anchor?.col ?? (given === undefined ? undefined : el.col);
  if (col === undefined) throw new CommandError(`moving ${el.id} needs a column`);
  const lane = given ?? anchor?.lane ?? el.lane;
  if (anchor) {
    if (anchor.type !== el.type) throw new CommandError(`${anchor.id} is not a ${el.type}, like ${el.id}`);
    if (anchor.col !== col) throw new CommandError(`${anchor.id} is not in column ${col}`);
    const lanes = lanesOf(board);
    const target = laneAmong(lanes, { lane });
    if (laneAmong(lanes, anchor) !== target) throw new CommandError(`${anchor.id} is not in lane ${target}`);
  }
  return { event: "ElementMoved", board: board.id, id: el.id, col, lane, before: anchor?.id };
}

/** The lane a card is sent to across a story map (T404): only a story goes in one, and only one the board has. */
function laneGiven(board: Board, format: Format, type: string, lane: string | undefined): string | undefined {
  if (lane === undefined) return undefined;
  if (type !== format.sliced)
    throw new CommandError(
      format.sliced
        ? `only a ${format.sliced} goes in a lane; cards move between columns`
        : `${format.name.en} boards take no \`lane\`: cards are placed by column`,
    );
  return requireLane(board, format, lane);
}

/**
 * Shift and an arrow on a sequence (T598): a message up or down a row, a participant left or right a column; the
 * move that says it, or undefined at the end it goes towards, or for an arrow across its order.
 */
export function orderStep(
  board: Board,
  format: Format,
  id: string,
  direction: "up" | "down" | "left" | "right",
): Extract<Command, { kind: "move" }> | undefined {
  const el = findElement(board, id);
  if (!el) return undefined;
  const [back, on] = drawnAsArrow(format, el.type) ? ["up", "down"] : ["left", "right"];
  const peers = board.elements.filter((other) => sameRow(format, other.type, el.type));
  const at = peers.indexOf(el);
  if (direction === back) {
    const before = peers[at - 1];
    return before && { kind: "move", board: board.id, id, before: before.id };
  }
  if (direction !== on || at === peers.length - 1) return undefined;
  const after = peers[at + 2];
  return { kind: "move", board: board.id, id, ...(after ? { before: after.id } : {}) };
}
