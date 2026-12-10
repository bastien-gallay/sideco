/**
 * Boards as text, for the agent. Two readings, the first in describe.ts:
 *
 * - `describeBoard`: the whole board, compact enough to read on every turn, or a
 *   part of it; `describeCard`: one card with what is tied to it.
 * - `describeChanges`: what one actor did since a given point, net of back-and-forth
 *   (an element renamed twice shows once; one added then removed does not show; a
 *   gesture and the undo that takes it back show neither).
 *
 * Lines carry a sign so the meaning survives without colour: + added, − removed,
 * ~ renamed, → moved.
 */

import { quote, under } from "./describe.ts";
import { type Added, type Change, type Entry, type Net, nextInLane, type Origin } from "./digest-net.ts";
import { netChanges } from "./digest-replay.ts";
import type { Actor, Recorded } from "./events.ts";
import { findFormat, planAxis } from "./formats.ts";
import { arrowOf } from "./model.ts";
import { findBoard, findElement, type Workspace } from "./workspace.ts";

export { describeBoard, describeBoards, describeCard, type Part } from "./describe.ts";

export interface Changes {
  /** Empty when nothing changed. */
  text: string;
  count: number;
  /** The journal position this digest is current to. */
  upTo: number;
  /** Whether the actor handed the turn to the agent in this span. */
  passed: boolean;
  /** What the lines name, board by board, so a page can mark what the reader has not read yet. */
  about: Subjects[];
}

/** The cards and the discussions the lines of a digest name on one board, each once. */
export interface Subjects {
  board: string;
  elements: string[];
  /** Each discussion by the id of the note that opened it. */
  threads: string[];
}

/** What `by` changed on the boards in events after `after`. */
export function describeChanges(
  events: readonly Recorded[],
  after: number,
  by: Actor = "human",
  /** The boards the reader is told about; all of them when not given. */
  only?: (board: string) => boolean,
): Changes {
  const read = only ? events.filter((e) => !("board" in e) || only(e.board)) : events;
  return describeNet(netChanges(read, after, by), events);
}

/** The digest of a replay of `events`: its lines, worded against the workspace it ends at. */
export function describeNet(net: Net, events: readonly Recorded[]): Changes {
  const told = net.entries.flatMap((entry) => {
    const line = word(net.ws, entry.board, entry.change);
    return line === undefined ? [] : [{ ...entry, line: `${line}${byWhom(entry)}` }];
  });
  return {
    text: render(net, told),
    count: told.length,
    // Up to the last event of all: what was left out is not for this reader later either.
    upTo: events.at(-1)?.seq ?? 0,
    passed: net.passed,
    about: subjects(told),
  };
}

type Said<K extends Change["kind"]> = (
  change: Extract<Change, { kind: K }>,
  ws: Workspace,
  boardId: string,
) => string | undefined;

/** Where a lane was added: before another, else at the end. */
const placed = (before: string | undefined): string => (before ? ` before ${before}` : " at the end");

/** How each kind of change is said, in one line. */
const SAID: { [K in Change["kind"]]: Said<K> } = {
  passed: () => undefined, // said at the foot
  "board-created": (c) =>
    `+ board created: ${quote(c.title)} (${c.format})${c.folder ? ` in ${quote(c.folder)}` : ""}`,
  "board-retitled": (c) => `~ board retitled ${quote(c.title)}`,
  "board-purposed": (c) =>
    c.purpose ? `~ board asks ${quote(c.purpose)}` : "~ board back to its workshop's question",
  "board-foldered": (c) => (c.folder ? `~ board filed in ${quote(c.folder)}` : "~ board out of its folder"),
  "board-origin": (c) => (c.origin ? `~ board details ${c.origin}` : "~ board details no card"),
  "lane-named": (c) =>
    c.label ? `~ lane ${c.lane} named ${quote(c.label)}` : `~ lane ${c.lane} back to its workshop's name`,
  "lane-hinted": (c) =>
    c.hint ? `~ lane ${c.lane} hinted ${quote(c.hint)}` : `~ lane ${c.lane} back to its workshop's hint`,
  "axis-named": (c, ws, boardId) => {
    if (!c.label) return `~ axis ${c.axis} back to its workshop's`;
    const board = findBoard(ws, boardId);
    const format = board && findFormat(board.format);
    const axis = format && planAxis(format, { axes: { [c.axis]: c } }, c.axis, "en");
    return `~ axis ${c.axis} named ${quote(c.label)}${axis ? ` (${axis.low} → ${axis.high})` : ""}`;
  },
  "lane-added": (c) => `+ lane ${c.lane}${c.label ? ` ${quote(c.label)}` : ""} added${placed(c.before)}`,
  "lane-removed": (c) => `− lane ${c.lane} removed`,
  "lane-moved": (c) => `~ lane ${c.lane} moved ${c.before ? `before ${c.before}` : "to the end"}`,
  "board-removed": () => "− board removed",
  "board-restored": () => "+ board restored",
  added: (c, ws, boardId) => `${addedLine(ws, boardId, c)}${c.restored ? " restored" : ""}`,
  renamed: (c) => `~ ${c.id} renamed ${quote(c.from)} → ${quote(c.to)}`,
  moved: (c, ws, boardId) => movedLine(ws, boardId, c.id, c.from),
  placed: (c) => `→ ${c.id} placed at ${c.at.x},${c.at.y}`,
  placing: (c) => `~ cards placed ${c.byHand ? "by hand" : "by their links"}`,
  viewed: (c) => `~ board viewed ${c.view ? "folded: each story's tasks under it" : "plain"}`,
  labeled: (c) => `~ ${c.id} ${c.on ? "labeled" : "unlabeled"} ${c.label}`,
  annotated: (c) => `~ ${c.id} detail: ${under(c.detail) || "(cleared)"}`,
  marked: (c) => `~ ${c.id} ${c.done ? "marked done" : "no longer done"}`,
  removed: (c) => `− ${c.id} ${c.type} ${quote(c.label)} removed`,
  renumbered: (c) => `~ ${c.id} renumbered as ${c.to}${c.type ? `, a ${c.type}` : ""}`,
  "column-inserted": (c) => `+ empty column inserted at ${c.at} (columns from ${c.at} shifted right)`,
  "column-removed": (c) => `− empty column ${c.at} removed (columns from ${c.at + 1} shifted left)`,
  "column-moved": (c) => columnsMovedLine(c.from, c.last ?? c.from, c.to),
  linked: (c) => `+ link ${c.src} ${arrowOf(c)} ${c.dst}${c.label ? ` ${quote(c.label)}` : ""}`,
  unlinked: (c) => `− link ${c.src} -> ${c.dst}`,
  parented: (c) => (c.parent ? `~ ${c.id} attached to ${c.parent}` : `~ ${c.id} detached from ${c.was}`),
  grouped: (c) =>
    c.group === undefined
      ? `~ ${c.id} out of its group`
      : `~ ${c.id} gathered${c.with.length > 0 ? ` with ${c.with.join(", ")}` : ""}`,
  topped: (c) => `~ ${c.id} put on top of ${c.over.join(", ")}`,
  // No card: the focus that was there is lifted.
  focused: (c) =>
    c.ids.length === 0 ? "focus lifted" : `focus on ${c.ids.join(", ")}${c.reason ? `: ${c.reason}` : ""}`,
  noted: (c) => {
    const on = c.target ? ` on ${c.target}` : "";
    // Written through the public host, a note names its author (T315).
    const by = c.author ? ` by ${c.author}` : "";
    return c.thread
      ? `reply ${c.id}${by} to ${c.thread}${on}: ${c.text}`
      : `note ${c.id}${by}${on}: ${c.text}`;
  },
  resolved: (c) => `✓ note ${c.id} resolved`,
  reopened: (c) => `↺ note ${c.id} reopened`,
  withdrawn: (c) => `− note ${c.id} taken back`,
};

/** The gestures on one card: each line names that card, and the person who made it through the public host (T469). */
const CARD_GESTURES = new Set([
  "added",
  "renamed",
  "moved",
  "placed",
  "annotated",
  "labeled",
  "marked",
  "removed",
  "renumbered",
] as const);

type CardGesture = Extract<Change, { kind: typeof CARD_GESTURES extends Set<infer K> ? K : never }>;

const isCardGesture = (change: Change): change is CardGesture =>
  (CARD_GESTURES as ReadonlySet<string>).has(change.kind);

/** A note says its author itself (T315): only a card's gesture is followed by it. */
const byWhom = ({ change, author }: Entry): string =>
  author && isCardGesture(change) ? ` (by ${author})` : "";

/** One change as a line for the reader; undefined for a move that ended where it started. */
function word(ws: Workspace, boardId: string, change: Change): string | undefined {
  return (SAID[change.kind] as Said<Change["kind"]>)(change, ws, boardId);
}

/** The cards a change is about, and the discussion it belongs to: what its line names. */
function named(change: Change): { elements: string[]; thread?: string } {
  if (isCardGesture(change)) return { elements: [change.kind === "renumbered" ? change.to : change.id] };
  switch (change.kind) {
    case "linked":
    case "unlinked":
      return { elements: [change.src, change.dst] };
    case "parented":
      return { elements: [change.id, ...(change.parent ? [change.parent] : [])] };
    case "grouped":
      return { elements: [change.id, ...change.with] };
    case "topped":
      return { elements: [change.id, ...change.over] };
    case "focused":
      return { elements: change.ids };
    case "noted":
      return { elements: change.target ? [change.target] : [], thread: change.thread ?? change.id };
    case "resolved":
    case "reopened":
      return { elements: [], thread: change.id };
    case "withdrawn":
      return { elements: [], thread: change.thread ?? change.id };
    // The board, its columns and lanes, a turn passed: no card, no thread.
    default:
      return { elements: [] };
  }
}

/** What the changes told name, grouped by board; a board whose lines name nothing is left out. */
function subjects(told: readonly Entry[]): Subjects[] {
  const boards = new Map<string, { elements: Set<string>; threads: Set<string> }>();
  for (const { board, change } of told) {
    const { elements, thread } = named(change);
    if (elements.length === 0 && thread === undefined) continue;
    const on = boards.get(board) ?? { elements: new Set(), threads: new Set() };
    boards.set(board, on);
    for (const id of elements) on.elements.add(id);
    if (thread !== undefined) on.threads.add(thread);
  }
  return [...boards].map(([board, on]) => ({
    board,
    elements: [...on.elements],
    threads: [...on.threads],
  }));
}

function addedLine(ws: Workspace, boardId: string, { id, type, label, col, lane }: Added): string {
  const layout = findFormat(findBoard(ws, boardId)?.format ?? "")?.layout;
  const where = layout === "timeline" ? ` (col ${col})` : layout === "columns" ? ` (lane ${lane})` : "";
  return `+ ${id} ${type} ${quote(label)}${where}`;
}

/** The move from where the reader last saw the element to where it is now; undefined when it is back in place. */
function movedLine(ws: Workspace, boardId: string, id: string, from: Origin): string | undefined {
  const board = findBoard(ws, boardId);
  const el = board ? findElement(board, id) : undefined;
  if (!board || !el) return undefined;
  const layout = findFormat(board.format)?.layout;
  if (layout === "sequence") return orderLine(id, from.next, nextInLane(board, el));
  if (layout !== "columns")
    return from.col === el.col ? undefined : `→ ${id} moved col ${from.col} → ${el.col}`;
  const next = nextInLane(board, el);
  if (from.lane !== el.lane)
    return `→ ${id} moved lane ${from.lane} → ${el.lane}${next ? `, before ${next}` : ""}`;
  if (from.next === next) return undefined;
  return next
    ? `→ ${id} moved before ${next} in lane ${el.lane}`
    : `→ ${id} moved to the end of lane ${el.lane}`;
}

/** A sequence's place is its order (T598): the card of its kind it now stands before, or the end. */
function orderLine(id: string, was: string | undefined, next: string | undefined): string | undefined {
  if (was === next) return undefined;
  return next ? `→ ${id} moved before ${next}` : `→ ${id} moved to the end`;
}

function render({ ws, gone, passed, words }: Net, told: { board: string; line: string }[]): string {
  if (told.length === 0 && !passed) return "";
  const lines: string[] = [];
  for (const board of new Set(told.map((entry) => entry.board))) {
    lines.push(`board ${board} ${quote(findBoard(ws, board)?.title ?? gone.get(board) ?? board)}`);
    for (const entry of told) if (entry.board === board) lines.push(`  ${entry.line}`);
  }
  const message = words.join(" / ");
  if (passed)
    lines.push(message ? `The human passed you the turn: ${message}` : "The human passed you the turn.");
  return lines.join("\n");
}

/** Columns `from` to `last` moved to start at `to`, and the columns they passed: one column, or a run (T427). */
function columnsMovedLine(from: number, last: number, to: number): string {
  const right = to > from;
  const passed = columnsSaid(right ? last + 1 : to, right ? to + last - from : from - 1);
  const moved =
    from === last
      ? `column ${from} moved to ${to} with its cards`
      : `columns ${from} to ${last} moved to ${to} with their cards`;
  return `~ ${moved} (${passed} shifted ${right ? "left" : "right"})`;
}

const columnsSaid = (first: number, last: number): string =>
  first === last ? `column ${first}` : `columns ${first} to ${last}`;
