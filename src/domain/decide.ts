/**
 * Commands become events here, or are refused. `decide` reads the workspace and
 * never changes it; every rule about what a board may contain starts in this file,
 * where a card goes is read from placement.ts, and what its lanes and axes may
 * become from lane-decide.ts.
 */

import { cutThrough, linkToCut, sharedFrame } from "./between.ts";
import { removeBoards } from "./boards-chosen.ts";
import { pinEmptied, place, placeAdded, placing } from "./by-hand.ts";
import { columnAfterMove, lastColumn, runMoves } from "./columns.ts";
import { type Command, CommandError } from "./commands.ts";
import type { Actor, BoardEvent, SidecoEvent } from "./events.ts";
import { fileBoards, filedWith, renameFolder } from "./folders.ts";
import { type ElementType, type Format, findType, lanesOf, NOTE_PREFIX, noKind } from "./formats.ts";
import { gathering, topping } from "./groups-decide.ts";
import { noBoard, requireElement, requireFormat, requireNote } from "./guards.ts";
import { colourLabel } from "./label-colour.ts";
import { hasLabel, normalLabel, sameLabel } from "./labels.ts";
import { decideOnLanes } from "./lane-decide.ts";
import { noteLink, notesFollow } from "./link-notes.ts";
import { claim, mint } from "./minting.ts";
import { kindOf } from "./model.ts";
import { checkOrigin } from "./origin.ts";
import { attachIfHeld, attaching, fromCard } from "./parent-decide.ts";
import { besideIn, move, placeNew, stays } from "./placement.ts";
import { linked, relink } from "./relink.ts";
import { renumbering } from "./renumber.ts";
import { messageOf } from "./sequence-link.ts";
import { decideOnSession } from "./session-decide.ts";
import { addressee } from "./sessions.ts";
import { threadOf, threads } from "./threads.ts";
import { copy, transfer } from "./transfer.ts";
import { takeBack } from "./undo-across.ts";
import { viewing } from "./viewing.ts";
import { type Board, findBoard, findSession, type Workspace } from "./workspace.ts";

export interface Context {
  actor: Actor;
  session?: string;
  /** The person behind a human gesture made through the public host (T315). */
  author?: string;
  /** The commands of the batch are one gesture, board by board: one undo takes them back together (S333). */
  together?: boolean;
}

export interface Decision {
  events: SidecoEvent[];
  /** The id given to the element or note this command created, if any. */
  minted?: string;
  /**
   * The command is refused, and why; its events are still recorded. An undo
   * blocked by the other author's change says so, and the blocked gestures leave
   * the trail, so that the next undo takes the one under them.
   */
  refused?: string;
}

/** A gesture's events, after those that pin a frame it empties where it is drawn (T493); none, none. */
const pinned = (board: Board, going: readonly string[], events: BoardEvent[]): BoardEvent[] =>
  events.length === 0 ? events : [...pinEmptied(board, going), ...events];

/** A command that asks for what already is: accepted, and nothing is recorded. */
const unchanged = (): { events: never[] } => ({ events: [] });

type BoardCommand = Extract<Command, { board: string }>;

export function decide(ws: Workspace, cmd: Command, ctx: Context): Decision {
  if (cmd.kind === "colour-label") return { events: colourLabel(ws, cmd) };
  // Not joined: each board's filing is a gesture of its own (D81), marked as one renaming that one undo takes back (T692).
  if (cmd.kind === "rename-folder") return { events: renameFolder(ws, cmd) };
  if (cmd.kind === "file-boards") return { events: fileBoards(ws, cmd) };
  if (cmd.kind === "remove-boards") return { events: removeBoards(ws, cmd) };
  if (!("board" in cmd)) return { events: decideOnSession(ws, cmd, ctx) };
  const decision = decideOnBoard(ws, cmd, ctx);
  // One gesture, one undo.
  const events = decision.events.map((e, i): BoardEvent => (i === 0 ? e : { ...e, joined: true }));
  return { ...decision, events };
}

interface BoardDecision {
  events: BoardEvent[];
  minted?: string;
  refused?: string;
}

function decideOnBoard(ws: Workspace, cmd: BoardCommand, ctx: Context): BoardDecision {
  if (cmd.kind === "undo" || cmd.kind === "redo") return takeBack(ws, cmd, ctx);
  if (cmd.kind === "create-board") {
    if (findBoard(ws, cmd.board)) {
      throw new CommandError(`board "${cmd.board}" already exists; write to it, or choose another id`);
    }
    requireFormat(cmd.format);
    const holder = cmd.origin ? checkOrigin(ws, cmd.board, cmd.origin) : undefined;
    const origin = cmd.origin ? { origin: cmd.origin } : {};
    // Filed as it is made (T687): none given, the folder of the card's board, as an archive takes its source's
    // (boardFrom gives the cards' own); "" given is none.
    const folder = cmd.folder ?? holder?.folder;
    const filed = folder ? { folder } : {};
    return {
      events: [
        {
          event: "BoardCreated",
          board: cmd.board,
          title: cmd.title,
          format: cmd.format,
          ...origin,
          ...filed,
        },
      ],
    };
  }

  const board = findBoard(ws, cmd.board);
  if (!board) throw noBoard(ws, cmd.board);
  const format = requireFormat(board.format);
  const b = board.id;

  switch (cmd.kind) {
    case "purpose":
      if ((board.purpose ?? "") === cmd.purpose) return unchanged();
      return { events: [{ event: "BoardPurposed", board: b, purpose: cmd.purpose }] };
    case "origin":
      if ((board.origin ?? "") === cmd.card) return unchanged();
      if (cmd.card) checkOrigin(ws, b, cmd.card);
      return { events: [{ event: "BoardOriginSet", board: b, origin: cmd.card }] };
    case "folder":
      if ((board.folder ?? "") === cmd.folder) return unchanged();
      return { events: [{ event: "BoardFoldered", board: b, folder: cmd.folder }] };
    case "retitle":
      if (board.title === cmd.title) return unchanged();
      return { events: [{ event: "BoardRetitled", board: b, title: cmd.title }] };
    case "name-lane":
    case "hint-lane":
    case "name-axis":
    case "add-lane":
    case "remove-lane":
    case "move-lane":
      return decideOnLanes(board, format, cmd);
    case "remove-board":
      return { events: [{ event: "BoardRemoved", board: b, title: board.title }] };
    case "add":
      return add(ws, board, format, cmd);
    case "rename":
      if (requireElement(board, cmd.id).label === cmd.label) return unchanged();
      return { events: [{ event: "ElementRenamed", board: b, id: cmd.id, label: cmd.label }] };
    case "label": {
      const el = requireElement(board, cmd.id);
      const kept: string[] = [];
      for (const raw of cmd.labels) {
        const label = normalLabel(raw);
        if (label && !hasLabel(el, label) && !kept.some((other) => sameLabel(other, label))) kept.push(label);
      }
      if (kept.length === 0) return unchanged();
      return { events: kept.map((label) => ({ event: "ElementLabeled", board: b, id: el.id, label })) };
    }
    case "unlabel": {
      const el = requireElement(board, cmd.id);
      const gone: string[] = [];
      for (const raw of cmd.labels) {
        const label = normalLabel(raw);
        const own = el.labels?.find((other) => sameLabel(other, label));
        if (!own) throw new CommandError(`${el.id} has no label ${label}`);
        if (!gone.includes(own)) gone.push(own);
      }
      return { events: gone.map((label) => ({ event: "ElementUnlabeled", board: b, id: el.id, label })) };
    }
    case "annotate":
      if ((requireElement(board, cmd.id).detail ?? "") === cmd.detail) return unchanged();
      return { events: [{ event: "ElementAnnotated", board: b, id: cmd.id, detail: cmd.detail }] };
    case "mark": {
      const el = requireElement(board, cmd.id);
      if (format.doneLast) {
        // Done is the last lane: the card goes there, or back to the lane before it.
        const lanes = lanesOf(board);
        const to = cmd.done ? lanes.at(-1) : el.lane === lanes.at(-1) ? lanes.at(-2) : undefined;
        if (to === undefined || to === el.lane) return unchanged();
        return { events: [{ event: "ElementMoved", board: b, id: el.id, col: el.col, lane: to }] };
      }
      if ((el.done ?? false) === cmd.done) return unchanged();
      return { events: [{ event: "ElementMarked", board: b, id: cmd.id, done: cmd.done }] };
    }
    case "place":
      return { events: place(board, format, cmd) };
    case "placing":
      return { events: placing(board, format, cmd) };
    case "view":
      return { events: viewing(board, format, cmd) };
    case "move": {
      const moved = move(board, format, cmd);
      return stays(board, format, moved) ? unchanged() : { events: [moved] };
    }
    case "transfer":
      return { events: transferred(ws, board, cmd) };
    case "copy":
      return copy(ws, board, cmd);
    case "remove":
      requireElement(board, cmd.id);
      return { events: pinned(board, [cmd.id], [{ event: "ElementRemoved", board: b, id: cmd.id }]) };
    case "renumber":
      return renumbering(ws, board, format, cmd);
    case "insert-column":
      if (format.layout !== "timeline")
        throw new CommandError(`${format.name.en} boards have no columns to insert`);
      return { events: [{ event: "ColumnInserted", board: b, at: cmd.at }] };
    case "remove-column": {
      if (format.layout !== "timeline")
        throw new CommandError(`${format.name.en} boards have no columns to remove`);
      const last = lastColumn(board);
      if (cmd.at > last) throw new CommandError(`no column ${cmd.at}: the last one is ${last}`);
      const held = board.elements.filter((el) => el.col === cmd.at).map((el) => el.id);
      if (held.length > 0)
        throw new CommandError(`column ${cmd.at} holds ${held.join(", ")}: move or remove them first`);
      return { events: [{ event: "ColumnRemoved", board: b, at: cmd.at }] };
    }
    case "move-column": {
      if (format.layout !== "timeline")
        throw new CommandError(`${format.name.en} boards have no columns to move`);
      // A run of columns, as an activity with its steps (T416), is moved one column at a time, in one gesture.
      const count = cmd.count ?? 1;
      const last = lastColumn(board);
      if (cmd.from + count - 1 > last)
        throw new CommandError(`no column ${cmd.from + count - 1}: the last one is ${last}`);
      // Past the last column, the way there (T638): already at the end, an empty column inserted before the
      // column pushes it on; otherwise it goes to the end.
      if (cmd.to + count - 1 > last) {
        const run = count > 1 ? `${cmd.from}-${cmd.from + count - 1}` : `${cmd.from}`;
        const way =
          cmd.from + count - 1 === last
            ? `insert-col ${cmd.from} puts an empty column before it`
            : `move-col ${run} ${last - count + 1} takes it to the end`;
        throw new CommandError(`no column ${cmd.to + count - 1}: the last one is ${last}; ${way}`);
      }
      const moves = runMoves(cmd.from, count, cmd.to);
      const after = (col: number) => moves.reduce((at, m) => columnAfterMove(at, m.from, m.to), col);
      if (board.elements.every((el) => after(el.col) === el.col)) return unchanged();
      return { events: moves.map((m) => ({ event: "ColumnMoved" as const, board: b, ...m })) };
    }
    case "link": {
      const message = messageOf(board, format, cmd);
      return message ? messageSaid(ws, board, format, cmd, message) : linked(board, cmd);
    }
    case "attach":
    case "detach":
      return { events: pinned(board, [cmd.id], attaching(board, cmd)) };
    // A group new to the board takes an id the journal never gave one (T456).
    case "gather":
    case "ungather":
      return { events: gathering(board, cmd, `g${ws.seq + 1}`) };
    case "top":
      return { events: topping(board, cmd.id) };
    case "unlink":
      if (!board.edges.some((e) => e.src === cmd.src && e.dst === cmd.dst)) {
        throw new CommandError(`no link ${cmd.src} → ${cmd.dst} on "${b}"`);
      }
      return { events: [{ event: "EdgeRemoved", board: b, src: cmd.src, dst: cmd.dst }] };
    case "reverse": {
      const link = board.edges.find((e) => e.src === cmd.src && e.dst === cmd.dst);
      if (!link) throw new CommandError(`no link ${cmd.src} → ${cmd.dst} on "${b}"`);
      if (board.edges.some((e) => e.src === cmd.dst && e.dst === cmd.src))
        throw new CommandError(`${cmd.dst} already links to ${cmd.src}`);
      // Taken off, then laid the other way round: one gesture, one undo.
      return {
        events: [
          { event: "EdgeRemoved", board: b, src: cmd.src, dst: cmd.dst },
          { event: "EdgeAdded", board: b, src: cmd.dst, dst: cmd.src, label: link.label, ...kindOf(link) },
          ...notesFollow(board, cmd, { src: cmd.dst, dst: cmd.src }),
        ],
      };
    }
    case "relink":
      return relink(board, cmd);
    case "focus":
      for (const id of cmd.ids) requireElement(board, id);
      return {
        events: [
          cmd.ids.length === 0
            ? { event: "FocusCleared", board: b }
            : { event: "FocusSet", board: b, ids: cmd.ids, reason: cmd.reason },
        ],
      };
    case "note": {
      if (cmd.target) requireElement(board, cmd.target);
      const link = cmd.link && noteLink(board, cmd.link);
      const id = mint(ws, NOTE_PREFIX);
      return {
        events: [{ event: "NoteAdded", board: b, id, text: cmd.text, target: cmd.target, link }],
        minted: id,
      };
    }
    case "reply": {
      const note = requireNote(board, cmd.to);
      if (note.resolved) throw new CommandError(`note ${threadOf(note)} is resolved: open a new note`);
      const id = mint(ws, NOTE_PREFIX);
      return {
        events: [
          {
            event: "NoteAdded",
            board: b,
            id,
            text: cmd.text,
            target: note.target,
            thread: threadOf(note),
            link: note.link,
          },
        ],
        minted: id,
      };
    }
    case "resolve": {
      const note = requireNote(board, cmd.id);
      return { events: note.resolved ? [] : [{ event: "NoteResolved", board: b, id: threadOf(note) }] };
    }
    case "resolve-all": {
      const open = threads(board).filter((thread) => !thread.resolved);
      return { events: open.map((thread) => ({ event: "NoteResolved", board: b, id: thread.id })) };
    }
    case "unresolve": {
      const note = requireNote(board, cmd.id);
      return { events: note.resolved ? [{ event: "NoteReopened", board: b, id: threadOf(note) }] : [] };
    }
    case "pass": {
      if (cmd.to === "human")
        return { events: [{ event: "TurnPassed", board: b, to: cmd.to, message: cmd.message }] };
      if (cmd.target !== undefined && !findSession(ws, cmd.target))
        throw new CommandError(`no session "${cmd.target}" in this project`);
      const target = cmd.target ?? addressee(ws, b)?.id;
      return {
        events: [
          { event: "TurnPassed", board: b, to: cmd.to, message: cmd.message, ...(target ? { target } : {}) },
        ],
      };
    }
  }
}

function add(ws: Workspace, board: Board, format: Format, cmd: BoardCommand & { kind: "add" }) {
  const type = findType(format, cmd.type);
  if (!type) throw new CommandError(noKind(format, cmd.type));
  if (cmd.from) requireElement(board, cmd.from);
  const cut = linkToCut(board, format, cmd);
  const id = cmd.id === undefined ? mint(ws, type.prefix) : claim(ws, type, cmd.id, format);
  const anchor = cmd.before === undefined ? undefined : requireElement(board, cmd.before);
  const { col, lane } = placeNew(board, format, type, {
    col: cmd.col ?? (format.layout === "timeline" ? anchor?.col : undefined),
    lane: cmd.lane ?? (format.layout === "columns" ? anchor?.lane : undefined),
  });
  if (anchor) besideIn(format, anchor, { type: type.id, col, lane });
  const events: BoardEvent[] = [
    {
      event: "ElementAdded",
      board: board.id,
      id,
      type: type.id,
      label: cmd.label,
      col,
      lane,
      detail: cmd.detail,
    },
  ];
  // Added last in its cell, then put in its place: one gesture, one undo.
  if (anchor) events.push({ event: "ElementMoved", board: board.id, id, col, lane, before: anchor.id });
  if (cmd.from) events.push(fromCard(board, cmd.from, { id, type: type.id }, cmd.edgeLabel));
  // On a link inside a frame, the card goes in the frame too (T685).
  if (cut)
    events.push(
      ...cutThrough(board, cut, id, cmd.edgeLabel),
      ...attachIfHeld(board, sharedFrame(board, cut), { id, type: type.id }),
    );
  // By hand, the new card takes a place of its own: only its kind and its words, which size it, matter here.
  const added = {
    id,
    type: type.id,
    label: cmd.label,
    col,
    lane,
    by: "agent",
    addedSeq: 0,
    changedSeq: 0,
  } as const;
  const placed = placeAdded(board, added, cmd.from, cmd.between);
  if (placed) events.push(placed);
  return { events, minted: id };
}

/** A sequence's message said by a link (T584): the card added from its sender, then linked to its receiver. */
function messageSaid(
  ws: Workspace,
  board: Board,
  format: Format,
  cmd: Extract<Command, { kind: "link" }>,
  message: ElementType,
) {
  const made = add(ws, board, format, {
    kind: "add",
    board: board.id,
    type: message.id,
    label: cmd.label ?? "",
    from: cmd.src,
  });
  const toReceiver: BoardEvent = { event: "EdgeAdded", board: board.id, src: made.minted, dst: cmd.dst };
  return { ...made, events: [...made.events, toReceiver] };
}

/**
 * The cards moved to another board and, for an archive, that board filed in their folder (T520): the filing
 * after the arrivals, so the target's gesture keeps their name and one undo takes back both.
 */
function transferred(ws: Workspace, board: Board, cmd: Extract<Command, { kind: "transfer" }>): BoardEvent[] {
  const moved = transfer(ws, board, cmd);
  const to = findBoard(ws, cmd.to);
  if (!cmd.file || !to) return moved;
  return moved.toSpliced(moved.findLastIndex((e) => e.board === to.id) + 1, 0, ...filedWith(board, to));
}
