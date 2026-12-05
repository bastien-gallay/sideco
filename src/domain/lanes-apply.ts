/**
 * What the events about a board's frame do to it: its lanes named, hinted,
 * added, removed and moved, and its plan's axes (out of workspace.ts).
 */
import type { Recorded } from "./events.ts";
import { LANE_PREFIX, lanesOf } from "./formats.ts";
import type { Board } from "./model.ts";

type LaneEventName = "LaneNamed" | "LaneHinted" | "AxisNamed" | "LaneAdded" | "LaneRemoved" | "LaneMoved";
type LaneEvent = Extract<Recorded, { event: LaneEventName }>;
type Applies = { [K in LaneEventName]: (board: Board, e: Extract<LaneEvent, { event: K }>) => void };

const APPLIES: Applies = {
  LaneNamed: (board, e) => {
    if (e.label) board.lanes[e.lane] = e.label;
    else delete board.lanes[e.lane];
  },
  LaneHinted: (board, e) => {
    const hints = { ...board.hints };
    if (e.hint) hints[e.lane] = e.hint;
    else delete hints[e.lane];
    board.hints = hints;
  },
  AxisNamed: (board, e) => {
    const axes = { ...board.axes };
    if (e.label)
      axes[e.axis] = {
        label: e.label,
        ...(e.low ? { low: e.low } : {}),
        ...(e.high ? { high: e.high } : {}),
      };
    else delete axes[e.axis];
    board.axes = axes;
  },
  LaneAdded: (board, e) => {
    board.laneOrder = placed(board, e.lane, e.before);
    if (e.label) board.lanes[e.lane] = e.label;
    else delete board.lanes[e.lane];
    const n = /^lane-(\d+)$/.exec(e.lane)?.[1];
    if (n) board.minted[LANE_PREFIX] = Math.max(board.minted[LANE_PREFIX] ?? 0, Number(n));
  },
  LaneRemoved: (board, e) => {
    board.laneOrder = lanesOf(board).filter((lane) => lane !== e.lane);
    delete board.lanes[e.lane];
    if (board.hints?.[e.lane] !== undefined) {
      const { [e.lane]: _gone, ...hints } = board.hints;
      board.hints = hints;
    }
  },
  LaneMoved: (board, e) => {
    if (!lanesOf(board).includes(e.lane)) return;
    board.laneOrder = placed(board, e.lane, e.before);
  },
};

/** The board's lanes with `lane` put before `before`, or last when it names none of them. */
function placed(board: Board, lane: string, before: string | undefined): string[] {
  const order = lanesOf(board).filter((other) => other !== lane);
  const at = before === undefined ? -1 : order.indexOf(before);
  order.splice(at === -1 ? order.length : at, 0, lane);
  return order;
}

export function applyToLanes(board: Board, e: LaneEvent): void {
  (APPLIES[e.event] as (board: Board, e: LaneEvent) => void)(board, e);
}
