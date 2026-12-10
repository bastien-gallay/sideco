/**
 * What a board's frame is asked for: its lanes named, hinted, added, removed
 * or moved, and its axes named. Events or a refusal; the board is only read.
 */
import { type Command, CommandError } from "./commands.ts";
import type { BoardEvent } from "./events.ts";
import { type Format, hasLanes, LANE_PREFIX, lanesOf, laneWord } from "./formats.ts";
import { requireLane, requireOwnLanes } from "./guards.ts";
import { DEFAULT_LANE, laneAnchor, laneKind, storiesInLane } from "./story-lanes.ts";
import type { Board } from "./workspace.ts";

type LaneKind = "name-lane" | "hint-lane" | "name-axis" | "add-lane" | "remove-lane" | "move-lane";
type LaneDecision = { events: BoardEvent[]; minted?: string };
type On<K extends LaneKind> = (
  board: Board,
  format: Format,
  cmd: Extract<Command, { kind: K }>,
) => LaneDecision;

/** A command that asks for what already is: accepted, and nothing is recorded. */
const unchanged = (): { events: never[] } => ({ events: [] });

const LANES: { [K in LaneKind]: On<K> } = {
  "name-lane": (board, format, cmd) => {
    if (!hasLanes(format)) throw new CommandError(`${format.name.en} boards have no columns to name`);
    const lane = requireLane(board, format, cmd.lane);
    if ((board.lanes[lane] ?? "") === cmd.label) return unchanged();
    return { events: [{ event: "LaneNamed", board: board.id, lane, label: cmd.label }] };
  },
  "hint-lane": (board, format, cmd) => {
    if (!hasLanes(format)) throw new CommandError(`${format.name.en} boards have no columns`);
    const lane = requireLane(board, format, cmd.lane);
    if ((board.hints?.[lane] ?? "") === cmd.hint) return unchanged();
    return { events: [{ event: "LaneHinted", board: board.id, lane, hint: cmd.hint }] };
  },
  "name-axis": nameAxis,
  "add-lane": (board, format, cmd) => {
    requireOwnLanes(format, "add");
    if (cmd.before !== undefined) requireLane(board, format, cmd.before);
    const lane = cmd.lane ?? `${LANE_PREFIX}${(board.minted[LANE_PREFIX] ?? 0) + 1}`;
    if (lanesOf(board).includes(lane))
      throw new CommandError(`${laneWord(format)} ${lane} is already on "${board.id}"`);
    return {
      events: [
        {
          event: "LaneAdded",
          board: board.id,
          lane,
          label: cmd.label,
          before: laneAnchor(board, cmd.before),
        },
      ],
      minted: lane,
    };
  },
  "remove-lane": removeLane,
  "move-lane": (board, format, cmd) => {
    requireOwnLanes(format, "move");
    const lane = requireLane(board, format, cmd.lane);
    if (cmd.before !== undefined) {
      requireLane(board, format, cmd.before);
      if (cmd.before === lane) throw new CommandError(`column ${lane} cannot be placed before itself`);
    }
    // To the end of a story map is above To sort, as a lane added there (T664); To sort itself goes last.
    const before = lane === DEFAULT_LANE ? cmd.before : laneAnchor(board, cmd.before);
    const order = lanesOf(board);
    const next = order[order.indexOf(lane) + 1];
    if (next === before) return unchanged();
    return { events: [{ event: "LaneMoved", board: board.id, lane, before }] };
  },
};

export function decideOnLanes(
  board: Board,
  format: Format,
  cmd: Extract<Command, { kind: LaneKind }>,
): LaneDecision {
  return (LANES[cmd.kind] as On<LaneKind>)(board, format, cmd);
}

function nameAxis(board: Board, format: Format, cmd: Extract<Command, { kind: "name-axis" }>): LaneDecision {
  if (!format.grid) throw new CommandError(`${format.name.en} boards have no axes`);
  if (cmd.axis !== "x" && cmd.axis !== "y") throw new CommandError(`no axis "${cmd.axis}": x or y`);
  const was = board.axes?.[cmd.axis];
  const low = cmd.label ? (cmd.low ?? was?.low) : undefined;
  const high = cmd.label ? (cmd.high ?? was?.high) : undefined;
  if ((was?.label ?? "") === cmd.label && was?.low === low && was?.high === high) return unchanged();
  return {
    events: [
      {
        event: "AxisNamed",
        board: board.id,
        axis: cmd.axis,
        label: cmd.label,
        ...(low ? { low } : {}),
        ...(high ? { high } : {}),
      },
    ],
  };
}

function removeLane(
  board: Board,
  format: Format,
  cmd: Extract<Command, { kind: "remove-lane" }>,
): LaneDecision {
  requireOwnLanes(format, "remove");
  const lane = requireLane(board, format, cmd.lane);
  const inside = cardsIn(board, lane);
  const word = laneWord(format);
  if (inside.length > 0)
    throw new CommandError(
      `${word} ${lane} still has ${inside.length} card${inside.length > 1 ? "s" : ""} (${inside.join(", ")}): move or remove them first`,
    );
  if (lanesOf(board).length === 1)
    throw new CommandError(`a ${format.name.en.toLowerCase()} keeps at least one ${word}`);
  return { events: [{ event: "LaneRemoved", board: board.id, lane }] };
}

/** The cards in a lane: of a story map, the stories it holds, those of no lane counting for To sort (T404). */
function cardsIn(board: Board, lane: string): string[] {
  const cards = laneKind(board)
    ? storiesInLane(board, lane)
    : board.elements.filter((el) => el.lane === lane);
  return cards.map((el) => el.id);
}
