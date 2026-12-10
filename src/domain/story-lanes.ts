/**
 * The lanes of a story map (T404, after S376): horizontal lanes across the
 * columns, the kanban's lanes laid the other way. Each story is in one, by its
 * `lane`. The story map's own lane, `to-sort` ("To sort", "À trier"), stays under
 * the others and holds a story whose lane names none; without it, the last one does.
 * The lanes are drawn as bands once there are two.
 *
 * Before T404 they were slices: the journal's SliceAdded, SliceRemoved and
 * SliceNamed read as the lane events, and `slice-0`, the default slice, as `to-sort`.
 */
import type { BoardEvent } from "./events.ts";
import { findFormat, laneHint, laneName, lanesOf } from "./formats.ts";
import type { Locale } from "./i18n.ts";
import type { Board, Element } from "./model.ts";

export const DEFAULT_LANE = "to-sort";

/** The default slice before T404. */
const DEFAULT_SLICE = "slice-0";

/** The lane a slice id names: its own id, or for the default slice, the story map's lane. */
export const laneOfSlice = (slice: string): string => (slice === DEFAULT_SLICE ? DEFAULT_LANE : slice);

/** A slice event of the journal as the lane event it now is: a slice added before none went above the default one. */
function asLaneEvent(e: BoardEvent): BoardEvent {
  switch (e.event) {
    case "SliceAdded":
      return {
        event: "LaneAdded",
        board: e.board,
        lane: laneOfSlice(e.slice),
        label: e.label,
        before: laneOfSlice(e.before ?? DEFAULT_SLICE),
      };
    case "SliceRemoved":
      return { event: "LaneRemoved", board: e.board, lane: laneOfSlice(e.slice) };
    case "SliceNamed":
      return { event: "LaneNamed", board: e.board, lane: laneOfSlice(e.slice), label: e.label };
    default:
      return e;
  }
}

/** A recorded slice event as the lane event it now is, its seq, time and author kept. */
export function asLaneRecord<R extends { event: string }>(e: R): R {
  if (e.event !== "SliceAdded" && e.event !== "SliceRemoved" && e.event !== "SliceNamed") return e;
  const lane = asLaneEvent(e as unknown as BoardEvent);
  const { slice: _slice, before: _before, ...kept } = e as R & { slice?: string; before?: string };
  return { ...kept, ...lane } as unknown as R;
}

/** The kind of card a board puts in lanes across its columns: a story map's story. */
export const laneKind = (board: { format: string }): string | undefined => findFormat(board.format)?.sliced;

/** Where a lane goes when it is added before none: above the story map's own lane where it is last, else last. */
export function laneAnchor(board: Board, before: string | undefined): string | undefined {
  if (before !== undefined || !laneKind(board)) return before;
  // Only where To sort is last: put elsewhere by hand, the end is the end (T679).
  return lanesOf(board).at(-1) === DEFAULT_LANE ? DEFAULT_LANE : undefined;
}

/** The lanes drawn as bands, top to bottom: none on a board of a single lane. */
export function storyLanes(board: Board): string[] {
  const lanes = laneKind(board) ? lanesOf(board) : [];
  return lanes.length > 1 ? lanes : [];
}

/** The lane a story is in among `lanes`: its own, else the story map's, else the last. */
export function laneAmong(lanes: readonly string[], story: Pick<Element, "lane">): string | undefined {
  if (lanes.includes(story.lane)) return story.lane;
  return lanes.includes(DEFAULT_LANE) ? DEFAULT_LANE : lanes.at(-1);
}

/**
 * The stories a lane holds, of every lane, To sort included, even on a map of one
 * where none is drawn: a story of no lane counts for To sort (T404, T433).
 */
export function storiesInLane(board: Board, lane: string): Element[] {
  const kind = laneKind(board);
  const lanes = lanesOf(board);
  return board.elements.filter((e) => e.type === kind && laneAmong(lanes, e) === lane);
}

/** The lane a story is drawn in; none while the lanes are not drawn. */
export const laneOfStory = (board: Board, story: Pick<Element, "lane">): string | undefined =>
  laneAmong(storyLanes(board), story);

/** A lane's name in the reader's language: its own, else the story map's word for it. */
export const storyLaneName = (board: Board, lane: string, locale: Locale): string =>
  laneName(findFormat(board.format), board, lane, locale);

/** A version's description, its goal and its measure (T637), on one line; none when it has none. */
export const storyLaneHint = (board: Board, lane: string, locale: Locale): string | undefined =>
  laneHint(findFormat(board.format), board, lane, locale)?.replace(/\s+/g, " ").trim() || undefined;

interface LaneGroup {
  lane: string;
  stories: Element[];
}

/**
 * The stories lane by lane, top to bottom, among `among`: the board's by default,
 * or those of one cell. None while the lanes are not drawn.
 */
export function storiesByLane(board: Board, among: readonly Element[] = board.elements): LaneGroup[] {
  const kind = laneKind(board);
  const lanes = storyLanes(board);
  return lanes.map((lane) => ({
    lane,
    stories: among.filter((e) => e.type === kind && laneAmong(lanes, e) === lane),
  }));
}

/** The stories of a step in one lane, in their order: the cell a story moves in and is ranked in (T363). */
export function laneCellOf(
  board: Board,
  story: Pick<Element, "type" | "col">,
  lane: string | undefined,
): Element[] {
  const lanes = storyLanes(board);
  return board.elements.filter(
    (e) => e.type === story.type && e.col === story.col && laneAmong(lanes, e) === lane,
  );
}

/** Whether a card is in the lane: of a story map's stories, the lane it is drawn in; else its own. */
export const inLane = (board: Board, e: Element, lane: string): boolean =>
  laneKind(board) === e.type ? laneOfStory(board, e) === lane : e.lane === lane;

/** The name of a card's lane, for a column of a table; no column while the lanes are not drawn. */
export function laneCell(board: Board, locale: Locale): ((e: Element) => string) | undefined {
  const lanes = storyLanes(board);
  if (lanes.length === 0) return undefined;
  const kind = laneKind(board);
  return (e) => {
    const lane = e.type === kind ? laneAmong(lanes, e) : undefined;
    return lane ? storyLaneName(board, lane, locale) : "";
  };
}
