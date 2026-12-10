/**
 * Boards as text, for the agent: `describeBoard` reads the whole board, compact
 * enough to read on every turn, or a part of it; `describeCard`, one card with
 * what is tied to it. What changed since a given point is `digest.ts`.
 *
 * Lines carry a sign so the meaning survives without colour.
 */

import { type Command, CommandError } from "./commands.ts";
import { boardsIn } from "./folders.ts";
import { type Format, findFormat, laneHint, laneName, lanesOf, planAxis, wearsDone } from "./formats.ts";
import { type Kin, kinOf } from "./kin.ts";
import { arrowOf, type Note, type Pair, pairKey, samePair } from "./model.ts";
import { detailedIn } from "./origin.ts";
import {
  DEFAULT_LANE,
  laneKind,
  laneOfStory,
  storiesByLane,
  storiesInLane,
  storyLaneHint,
  storyLaneName,
  storyLanes,
} from "./story-lanes.ts";
import { threads } from "./threads.ts";
import { parentsOnMove } from "./transfer.ts";
import {
  type Board,
  type Element,
  findBoard,
  findElement,
  type Thread,
  type Workspace,
} from "./workspace.ts";

/** A part of a board to read instead of the whole; the fields combine. */
export interface Part {
  /** One lane, with the links and the notes that touch its cards. */
  lane?: string;
  /** One column of a timeline, likewise. */
  col?: number;
  /** The cards without their details, not even their first line. */
  brief?: boolean;
  /** The cards with their details whole; without, the first line of each (T577). */
  details?: boolean;
  /** The open notes and nothing else. */
  notes?: boolean;
}

/** The first line of every reading: the board, and the part read when it is not all of it. */
function heading(board: Board, part: string[]): string {
  const snap = board.byHand ? ", Snap" : "";
  const whole = `# ${board.id} — ${board.title} (${board.format}${snap}, seq ${board.changedSeq})`;
  return part.length === 0 ? whole : `${whole} · part: ${part.join(", ")}`;
}

/** How much of a card's detail a reading says: none, its first line, or all of it (T577). */
type Said = "none" | "first" | "all";

/** How a reading tells the agent to read the rest, as the command line or the MCP tool asks for it. */
export interface ReadMore {
  /** One card whole. */
  card: string;
  /** Every card's detail whole. */
  details: string;
  /** A card's resolved threads whole. */
  resolved: string;
}

export const CLI_MORE: ReadMore = { card: "sideco show ID", details: "--details", resolved: "--resolved" };

/** A detail's lines with text, the first of which a board read says (T577). */
const linesOf = (e: Element): string[] =>
  (e.detail ?? "").split(/\r?\n/).filter((line) => line.trim() !== "");

/** Whether a board read without details whole leaves some of a card's detail out. */
const cut = (e: Element): boolean => linesOf(e).length > 1;

function cardLine(board: Board, e: Element, said: Said = "all"): string {
  // A detail cut ends in an ellipsis on its card, where the agent reads it (T577).
  const text = said === "first" ? `${linesOf(e)[0] ?? ""}${cut(e) ? " …" : ""}` : e.detail;
  const detail = text && said !== "none" ? ` — ${under(text)}` : "";
  const labels = e.labels?.length ? ` [${e.labels.join(", ")}]` : "";
  const former = e.formerIds?.length ? ` (formerly ${e.formerIds.join(", ")})` : "";
  // On a Snap diagram, where the card stands: what Claude needs to place one beside it.
  const at = board.byHand && e.at ? ` at ${e.at.x},${e.at.y}` : "";
  // The card it is a part of, as the page shows it (T455).
  const kin = kinOf(board, e.id);
  const of = kin.gathered ? pileSaid(kin) : kin.parent ? ` ↳ ${kin.parent}` : "";
  return `  ${e.id}${former} ${e.type} ${quote(e.label)}${of}${at}${wearsDone(board, e) ? " ✓ done" : ""}${labels}${detail}`;
}

/** A point of a pile, as Claude reads it (T460): its top names the cards under it, each of them its top. */
function pileSaid(kin: Kin): string {
  if (kin.parent) return ` (under ${kin.parent})`;
  return kin.children.length > 0 ? ` (on top of ${kin.children.join(", ")})` : "";
}

function linkLine(edge: { src: string; dst: string; label?: string; undirected?: true }): string {
  return `  ${edge.src} ${arrowOf(edge)} ${edge.dst}${edge.label ? ` ${quote(edge.label)}` : ""}`;
}

/** What a note is on: its card, or its link by its pair (T333). */
function onWhat(board: Board, note: { target?: string; link?: Pair } | undefined): string | undefined {
  const link = note?.link;
  if (!link) return note?.target;
  // An open question never leaves in silence: its link gone, it is said so (T437).
  return board.edges.some((e) => samePair(e, link)) ? pairKey(link) : `a removed link ${pairKey(link)}`;
}

/** A link's thread, under the link: one step further in. */
const underLink = (thread: Thread): string[] => threadLines(thread, false, "").map((line) => `  ${line}`);

/** Who wrote a note: the person through the public host (T315), else human or agent. */
const writer = (note: Note): string => note.author ?? note.by;

/** A thread's lines; `on`, what its first note is on, said after its author: none under its link. */
function threadLines(thread: Thread, sayClosed = false, on = thread.notes[0]?.target): string[] {
  const [first, ...replies] = thread.notes;
  if (!first) return [];
  const closed = sayClosed && thread.resolved ? " (resolved)" : "";
  return [
    `  ${first.id} by ${writer(first)}${on ? ` on ${on}` : ""}: ${first.text}${closed}`,
    ...replies.map((reply) => `    ${reply.id} by ${writer(reply)}: ${reply.text}`),
  ];
}

export function describeBoard(board: Board, part: Part = {}, more: ReadMore = CLI_MORE): string {
  const format = findFormat(board.format);
  checkPart(board, format, part);
  const depth: Said = part.brief ? "none" : part.details ? "all" : "first";
  const elements = partOf(board, part);
  const trimmed = depth === "first" && !part.notes && elements.some(cut);

  const said = [
    part.lane !== undefined && `lane ${part.lane}`,
    part.col !== undefined && `col ${part.col}`,
    part.brief && "brief",
    trimmed && "first lines",
    part.notes && "notes",
  ].filter((word): word is string => typeof word === "string");
  const lines = [heading(board, said)];
  if (board.purpose) lines.push(`question: ${quote(board.purpose)}`);
  if (board.folder) lines.push(`folder: ${quote(board.folder)}`);
  // The card it details (S13): by its id, given once in the project, which `sideco show ID` finds.
  if (board.origin) lines.push(`details: ${board.origin}`);
  // A story map's version shown alone says what it is for (T637).
  const goal = part.lane !== undefined && laneKind(board) && storyLaneHint(board, part.lane, "en");
  if (goal) lines.push(`for: ${goal}`);
  const narrowed = part.lane !== undefined || part.col !== undefined;
  const shown = new Set(elements.map((e) => e.id));
  const show = (e: Element): string => cardLine(board, e, depth);
  // Details past their first line are left out, and it is said how to read them (T577).
  if (trimmed)
    lines.push(`(a detail ending in … goes on: read it with ${more.card}, or all with ${more.details})`);

  if (part.notes) {
    // The notes alone: the cards are left out.
  } else if (elements.length === 0) lines.push("(empty)");
  else if (format?.layout === "timeline") lines.push(...timelineLines(board, format, elements, show));
  else if (format?.layout === "columns") {
    for (const id of ["x", "y"] as const) {
      const axis = narrowed ? undefined : planAxis(format, board, id, "en");
      if (axis) lines.push(`axis ${id} ${quote(axis.label)} (${axis.low} → ${axis.high})`);
    }
    for (const id of lanesOf(board)) {
      if (part.lane !== undefined && id !== part.lane) continue;
      const hint = laneHint(format, board, id, "en");
      const laneSaid = laneName(format, board, id, "en");
      lines.push(`lane ${id} (${hint ? `${laneSaid}: ${hint}` : laneSaid})`);
      for (const e of elements) if (e.lane === id) lines.push(show(e));
    }
  } else {
    lines.push("elements");
    for (const e of elements) lines.push(show(e));
  }

  if (!narrowed) lines.push(...lanesLines(board));
  // Of a part, the links and the notes that touch a card shown.
  const edges = part.notes
    ? []
    : board.edges.filter((edge) => !narrowed || shown.has(edge.src) || shown.has(edge.dst));
  // A link's open notes go under it; once the link is gone, they are said no more (T333).
  const open = threads(board).filter((thread) => !thread.resolved);
  const onLink = (edge: Pair) => open.filter((thread) => samePair(thread.notes[0]?.link, edge));
  if (edges.length > 0)
    lines.push("links", ...edges.flatMap((edge) => [linkLine(edge), ...onLink(edge).flatMap(underLink)]));
  // A link's notes are said apart from it with the notes alone, or once it is gone (T437).
  const onCards = open.filter((thread) => {
    const { target, link } = thread.notes[0] ?? {};
    if (link) return part.notes === true || (!narrowed && !board.edges.some((e) => samePair(e, link)));
    return !narrowed || (target !== undefined && shown.has(target));
  });
  if (onCards.length > 0)
    lines.push(
      "open notes",
      ...onCards.flatMap((thread) => threadLines(thread, false, onWhat(board, thread.notes[0]))),
    );
  if (board.focus && !part.notes)
    lines.push(`focus: ${board.focus.ids.join(", ")}${board.focus.reason ? ` — ${board.focus.reason}` : ""}`);
  return lines.join("\n");
}

/** Refuses what a reading would leave unsaid: a card's threads asked of a board, a board's details of a card (T577). */
export function checkShow(
  card: boolean,
  asked: { details?: boolean; brief?: boolean; resolved?: boolean },
): void {
  if (asked.details && asked.brief)
    throw new CommandError("details and brief ask for opposite things: one of them");
  if (card && (asked.details || asked.brief))
    throw new CommandError("a card is read with its detail whole: details and brief are for a board");
  if (!card && asked.resolved)
    throw new CommandError("resolved is for one card's threads; a board says its open notes only");
}

/** Refuses a part the board does not have: a lane of a board in columns or of a story map, a column of a timeline. */
function checkPart(board: Board, format: Format | undefined, part: Part): void {
  const name = format?.name.en ?? board.format;
  if (part.lane !== undefined && laneKind(board)) {
    // A story map's lanes run across its columns (T404): one is read with the backbone above it (T433).
    const lanes = lanesOf(board);
    if (!lanes.includes(part.lane))
      throw new CommandError(`${name} has no lane "${part.lane}" (lanes: ${lanes.join(", ")})`);
  } else if (part.lane !== undefined) {
    if (format?.layout !== "columns") throw new CommandError(`${name} boards have no columns`);
    const lanes = lanesOf(board);
    if (!lanes.includes(part.lane))
      throw new CommandError(`${name} has no column "${part.lane}" (columns: ${lanes.join(", ")})`);
  }
  if (part.col !== undefined && format?.layout !== "timeline")
    throw new CommandError(`${name} boards have no columns`);
}

/** The cards of the part asked for: of one lane, of one column, or all of them. */
function partOf(board: Board, part: Part): Element[] {
  const kind = laneKind(board);
  if (part.lane !== undefined && kind) return storyLanePart(board, kind, part.lane, part.col);
  return board.elements.filter(
    (e) =>
      (part.lane === undefined || e.lane === part.lane) && (part.col === undefined || e.col === part.col),
  );
}

/** A story map's lane: its stories, and the activities and steps of the columns they stand in. */
function storyLanePart(board: Board, kind: string, lane: string, col: number | undefined): Element[] {
  const stories = new Set(storiesInLane(board, lane).filter((e) => col === undefined || e.col === col));
  const columns = new Set([...stories].map((e) => e.col));
  return board.elements.filter((e) => (e.type === kind ? stories.has(e) : columns.has(e.col)));
}

/** A story map's lane as the agent reads it: its id and its name; To sort says it is the default one. */
const laneSaid = (board: Board, lane: string): string =>
  `${lane} ${quote(storyLaneName(board, lane, "en"))}${lane === DEFAULT_LANE ? " (default)" : ""}`;

/** A story map's lanes, then each version's description once, what it is for (T637): not again in each column. */
function lanesLines(board: Board): string[] {
  const across = storyLanes(board);
  if (across.length === 0) return [];
  const goals = across.flatMap((lane) => {
    const goal = storyLaneHint(board, lane, "en");
    return goal ? [`  ${lane}: ${goal}`] : [];
  });
  return [`lanes: ${across.map((lane) => laneSaid(board, lane)).join(", ")}`, ...goals];
}

/** A timeline column by column, its rows in order. */
function timelineLines(
  board: Board,
  format: Format,
  elements: readonly Element[],
  show: (e: Element) => string,
): string[] {
  const columns = [...new Set(elements.map((e) => e.col))].sort((a, b) => a - b);
  return columns.flatMap((col) => [
    `col ${col}`,
    ...format.types.flatMap((type) =>
      cellLines(
        board,
        type.id === format.sliced,
        elements.filter((e) => e.col === col && e.type === type.id),
        show,
      ),
    ),
  ]);
}

/** The cards of one cell; of the stories of a story map, lane by lane, each named before its stories (T404). */
function cellLines(
  board: Board,
  inLanes: boolean,
  here: readonly Element[],
  show: (e: Element) => string,
): string[] {
  const groups = inLanes ? storiesByLane(board, here) : [];
  if (groups.length === 0) return here.map(show);
  return groups.flatMap(({ lane, stories }) =>
    stories.length > 0 ? [`  lane ${laneSaid(board, lane)}`, ...stories.map(show)] : [],
  );
}

/**
 * One card: its line, where it is, the board it opens with the workspace (S13), its links, and its threads; a closed
 * one by its id alone, unless `resolved` asks for it whole (T577).
 */
export function describeCard(
  board: Board,
  id: string,
  ws?: Workspace,
  resolved = false,
  more: ReadMore = CLI_MORE,
): string {
  const e = findElement(board, id);
  if (!e) throw new CommandError(`no card ${id} on "${board.id}"`);
  const format = findFormat(board.format);
  const lines = [heading(board, [`card ${id}`]), cardLine(board, e)];
  const lane = format?.sliced === e.type ? laneOfStory(board, e) : undefined;
  if (format?.layout === "timeline") lines.push(`  in col ${e.col}${lane ? `, lane ${lane}` : ""}`);
  else if (format?.layout === "columns")
    lines.push(`  in lane ${e.lane} (${laneName(format, board, e.lane, "en")})`);
  const opens = ws && detailedIn(ws, id);
  if (opens) lines.push(`  opens ${opens.id} ${quote(opens.title)}`);
  const kin = kinOf(board, id);
  if (!kin.gathered && kin.children.length > 0)
    lines.push(
      `parts (${kin.done} of ${kin.children.length} done)`,
      ...kin.children.map((part) => `  ${part}`),
    );
  const edges = board.edges.filter((edge) => edge.src === id || edge.dst === id);
  if (edges.length > 0) lines.push("links", ...edges.map(linkLine));
  const about = threads(board).filter((thread) => thread.notes[0]?.target === id);
  const told = resolved ? about : about.filter((thread) => !thread.resolved);
  if (told.length > 0) lines.push("notes", ...told.flatMap((thread) => threadLines(thread, true)));
  const closed = about.filter((thread) => thread.resolved && !resolved).map((thread) => thread.notes[0]?.id);
  if (closed.length > 0) lines.push(`resolved: ${closed.join(", ")} (${more.resolved} to read them)`);
  return lines.join("\n");
}

/** A text of several lines, its later lines set under the line that carries it. */
export function under(text: string): string {
  return text.replace(/\n/g, "\n      ");
}

/** Words between quotes, their own double quotes turned single. */
export function quote(text: string): string {
  return `"${text.replace(/"/g, "'")}"`;
}

/** Every board of the workspace, one line each, as `sideco boards` prints it and the MCP tool answers. */
export function describeBoards(ws: Workspace): string {
  if (ws.boards.length === 0) return 'no board yet; create one with `sideco board new "Title"`';
  const filed = (b: Board): string => (b.folder ? `  in "${b.folder}"` : "");
  const details = (b: Board): string => (b.origin ? `  details ${b.origin}` : "");
  return ws.boards
    .map((b) => `${b.id}  ${b.format}  ${b.elements.length} cards  "${b.title}"${filed(b)}${details(b)}`)
    .join("\n");
}

/** What a command says once done, at the command line and to an MCP client: the id it minted, if any. */
/** What a command said, then each warning it came with (T449). */
export const withWarnings = (said: string, warnings: readonly string[]): string =>
  [said, ...warnings.map((w) => `warning: ${w}`)].join("\n");

export function describeDone(minted: string | null | undefined, seq: number): string {
  return minted ?? `ok (seq ${seq})`;
}

/** What a batch says once applied: how many commands, and the ids they minted, in order. */
export function describeApplied(
  count: number,
  seq: number,
  minted: readonly (string | null | undefined)[],
): string {
  const ids = minted.filter((id): id is string => typeof id === "string");
  return `applied ${count} command${count > 1 ? "s" : ""} (seq ${seq})${ids.length ? `: ${ids.join(" ")}` : ""}`;
}

/** How many links of the cards copied lead to a card left behind: they stay where they are (T398). */
export function linksLeft(from: Board, ids: readonly string[]): number {
  const copied = new Set(ids);
  return from.edges.filter((edge) => copied.has(edge.src) !== copied.has(edge.dst)).length;
}

/** What a copy says, read on the workspace it left: copying takes nothing from the board it copies from (T398, T399). */
export function describeCopy(
  ws: Workspace,
  copy: { board: string; ids: readonly string[] },
  minted: string | null | undefined,
): string {
  const from = findBoard(ws, copy.board);
  return describeCopied(copy.ids, minted ?? "", from ? linksLeft(from, copy.ids) : 0);
}

/** What a copy says: each card and its copy, in the order given, then the links left behind (T398). */
export function describeCopied(ids: readonly string[], minted: string, left: number): string {
  const copies = minted.split(" ");
  const pairs = [...new Set(ids)].map((id, i) => `${id} → ${copies[i]}`).join(", ");
  const behind =
    left === 0
      ? ""
      : `\n${left} link${left === 1 ? " to a card" : "s to cards"} not copied ${left === 1 ? "was" : "were"} left`;
  return `copied ${pairs}${behind}`;
}

/**
 * What a move to another board says of the parents it undoes, read on the workspace before it (T455): one line
 * for each, nothing when none falls.
 */
export function moveSaid(
  ws: Workspace,
  move: { board: string; ids: readonly string[]; to: string },
): string[] {
  const from = findBoard(ws, move.board);
  if (!from) return [];
  const { fell, left } = parentsOnMove(from, findBoard(ws, move.to), new Set(move.ids));
  return [
    ...fell.map((el) => `${el.id} is no longer a part of ${el.parent}, which stays on "${from.id}"`),
    ...left.map((part) => `${part.id} stays on "${from.id}", no longer a part of ${part.parent}`),
  ];
}

/** What a folder's rename says, read before it (T686): the folder, its new name or emptied, the boards that moved. */
export function folderSaid(ws: Workspace, cmd: Extract<Command, { kind: "rename-folder" }>): string {
  if (cmd.to === cmd.folder) return `folder ${quote(cmd.folder)} has that name already: no board moved`;
  const ids = boardsIn(ws.boards, cmd.folder).map((board) => board.id);
  const what = cmd.to ? `renamed ${quote(cmd.to)}` : "emptied";
  return `folder ${quote(cmd.folder)} ${what}: ${ids.length} board${ids.length === 1 ? "" : "s"} (${ids.join(", ")})`;
}
