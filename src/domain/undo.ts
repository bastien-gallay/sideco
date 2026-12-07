/**
 * The way back. While the journal is folded, each board keeps, per author, the
 * gestures that author can still take back, each as the events that say the
 * opposite. Undo and redo append those events; nothing is ever rewritten.
 *
 * The trails are a projection like the rest of the board: replaying the journal
 * rebuilds them, so they survive a restart and a reload.
 */
import type { BoardEvent, Envelope, Recorded } from "./events.ts";
import { lanesOf } from "./formats.ts";
import { nameOf } from "./gesture-name.ts";
import { scatteredByUnlink } from "./groups.ts";
import { kindOf } from "./model.ts";
import { detachedByUnlink } from "./parent.ts";
import { relaid } from "./relink.ts";
import type { Board, Element } from "./workspace.ts";

/** How many gestures an author can take back on one board. */
export const UNDO_DEPTH = 50;

/** One gesture, as what would take it back. `seq` is the last event of the gesture. */
export interface Gesture {
  seq: number;
  inverse: BoardEvent[];
  /** What the gesture did, in the words of the CLI: `rename E1 "Paid"`. */
  name: string;
  /** The other author changed what this gesture wrote: taking it back is refused. */
  blocked?: Blocker;
}

/** Who undoes, or wrote: the actor, and the person behind it through the public host (T471). */
export type Who = Pick<Envelope, "actor" | "author">;

/** The change, by another author, that stands in the way of a gesture. */
export type Blocker = Who & { seq: number; name: string };

/** Whose trail a gesture is filed on: its author's, through the public host; else its actor's (T471). */
export const whoseTrail = (who: Who): string => who.author ?? who.actor;

export interface Trail {
  undo: Gesture[];
  redo: Gesture[];
}

/** The ways back of a board, by actor; a guest through the public host has one by e-mail (T471). */
export type Trails = Record<string, Trail>;

type Happened = Extract<Recorded, { board: string }>;

/** A link laid again as it was: its name, its author and its kind (T332). */
const laidAgain = (b: string, was: Board["edges"][number]): BoardEvent => ({
  event: "EdgeAdded",
  board: b,
  src: was.src,
  dst: was.dst,
  label: was.label,
  by: was.by,
  ...kindOf(was),
});

/** The card given back the parent it had (T455): attached to it, or detached from `now` where it had none. */
const parentAgain = (b: string, id: string, had: string | undefined, now: string): BoardEvent =>
  had === undefined
    ? { event: "ElementDetached", board: b, id, parent: now }
    : { event: "ElementAttached", board: b, id, parent: had };

/** The card given back the group it had (T456): gathered in it again, or taken out of `now` where it had none. */
const groupAgain = (b: string, id: string, had: string | undefined, now: string): BoardEvent =>
  had === undefined
    ? { event: "ElementScattered", board: b, id, group: now }
    : { event: "ElementGathered", board: b, id, group: had };

/** The ways back that write to a note, not to a card: a card gone does not stand in their way. */
const ON_NOTES: ReadonlySet<BoardEvent["event"]> = new Set([
  "NoteWithdrawn",
  "NoteRestored",
  "NoteResolved",
  "NoteReopened",
]);

/** A note taken back from its thread, which says where it was. */
const withdrawn = (b: string, note: { id: string; thread?: string }): BoardEvent => ({
  event: "NoteWithdrawn",
  board: b,
  id: note.id,
  ...(note.thread ? { thread: note.thread } : {}),
});

/**
 * The events that take `e` back, read from the board as it stands before `e`.
 * Undefined when `e` is not a gesture on the model: a focus, a hand-over are
 * said, not drawn, and are not taken back.
 */
export function invert(board: Board, e: Happened): BoardEvent[] | undefined {
  const b = board.id;
  const el = "id" in e ? board.elements.find((x) => x.id === e.id) : undefined;
  switch (e.event) {
    case "BoardRetitled":
      return [{ event: "BoardRetitled", board: b, title: board.title }];
    case "BoardPurposed":
      return [{ event: "BoardPurposed", board: b, purpose: board.purpose ?? "" }];
    case "BoardFoldered":
      return [{ event: "BoardFoldered", board: b, folder: board.folder ?? "" }];
    case "LaneNamed":
      return [{ event: "LaneNamed", board: b, lane: e.lane, label: board.lanes[e.lane] ?? "" }];
    case "LaneHinted":
      return [{ event: "LaneHinted", board: b, lane: e.lane, hint: board.hints?.[e.lane] ?? "" }];
    case "AxisNamed":
      return [{ event: "AxisNamed", board: b, axis: e.axis, label: "", ...board.axes?.[e.axis] }];
    case "LaneAdded":
      return [{ event: "LaneRemoved", board: b, lane: e.lane }];
    case "LaneRemoved":
      return [
        {
          event: "LaneAdded",
          board: b,
          lane: e.lane,
          label: board.lanes[e.lane] ?? "",
          before: laneAfter(board, e.lane),
        },
        ...(board.hints?.[e.lane]
          ? [{ event: "LaneHinted" as const, board: b, lane: e.lane, hint: board.hints[e.lane] ?? "" }]
          : []),
      ];
    case "LaneMoved":
      return [{ event: "LaneMoved", board: b, lane: e.lane, before: laneAfter(board, e.lane) }];
    case "BoardRemoved":
      return [{ event: "BoardRestored", board: b, title: board.title }];
    case "BoardRestored":
      return [{ event: "BoardRemoved", board: b, title: board.title }];
    case "ElementAdded":
    case "ElementRestored":
      return [{ event: "ElementRemoved", board: b, id: e.id }];
    case "ElementRenamed":
      return el && [{ event: "ElementRenamed", board: b, id: el.id, label: el.label }];
    case "ElementAnnotated":
      return el && [{ event: "ElementAnnotated", board: b, id: el.id, detail: el.detail ?? "" }];
    case "ElementMarked":
      return el && [{ event: "ElementMarked", board: b, id: el.id, done: el.done ?? false }];
    case "ElementPlaced":
      return el && [{ event: "ElementPlaced", board: b, id: el.id, ...(el.at ? { at: { ...el.at } } : {}) }];
    case "BoardPlacing":
      return [{ event: "BoardPlacing", board: b, byHand: board.byHand === true }];
    case "BoardViewed":
      return [{ event: "BoardViewed", board: b, ...(board.view ? { view: board.view } : {}) }];
    case "ElementLabeled":
      return el && [{ event: "ElementUnlabeled", board: b, id: el.id, label: e.label }];
    case "ElementUnlabeled":
      return el && [{ event: "ElementLabeled", board: b, id: el.id, label: e.label }];
    case "ElementMoved":
      return (
        el && [
          {
            event: "ElementMoved",
            board: b,
            id: el.id,
            col: el.col,
            lane: el.lane,
            before: after(board, el),
          },
        ]
      );
    case "ElementRemoved":
      return (
        el && [
          {
            event: "ElementRestored",
            board: b,
            id: el.id,
            type: el.type,
            label: el.label,
            col: el.col,
            lane: el.lane,
            detail: el.detail,
            done: el.done,
            ...(el.labels?.length ? { labels: [...el.labels] } : {}),
            ...(el.formerIds?.length ? { formerIds: [...el.formerIds] } : {}),
            ...(el.at ? { at: { ...el.at } } : {}),
            ...(el.parent ? { parent: el.parent } : {}),
            ...(el.group ? { group: el.group } : {}),
            ...(el.topped ? { topped: el.topped } : {}),
            by: el.by,
            ...(el.author ? { addedBy: el.author } : {}),
            addedSeq: el.addedSeq,
            before: after(board, el),
            edges: board.edges
              .filter((edge) => edge.src === el.id || edge.dst === el.id)
              .map(({ src, dst, label, by }) => ({ src, dst, label, by })),
          },
        ]
      );
    case "ElementRenumbered":
      return [
        {
          event: "ElementRenumbered",
          board: b,
          id: e.to,
          to: e.id,
          ...(e.type && el ? { type: el.type } : {}),
        },
      ];
    case "ColumnInserted":
      return [{ event: "ColumnRemoved", board: b, at: e.at }];
    case "ColumnRemoved":
      return [{ event: "ColumnInserted", board: b, at: e.at }];
    case "ColumnMoved":
      return [{ event: "ColumnMoved", board: b, from: e.to, to: e.from }];
    case "EdgeAdded": {
      const was = board.edges.find((edge) => edge.src === e.src && edge.dst === e.dst);
      return was ? [laidAgain(b, was)] : [{ event: "EdgeRemoved", board: b, src: e.src, dst: e.dst }];
    }
    case "EdgeRemoved": {
      const was = board.edges.find((edge) => edge.src === e.src && edge.dst === e.dst);
      if (was) return [laidAgain(b, was)];
      // An older journal's link that was the task's parent comes back as its parent (T455).
      const part = detachedByUnlink(board, e);
      if (part) return [{ event: "ElementAttached", board: b, id: part.id, parent: e.src }];
      // Or that gathered two points: the one it takes out goes back in (T456).
      const point = scatteredByUnlink(board, e);
      return point?.group
        ? [{ event: "ElementGathered", board: b, id: point.id, group: point.group }]
        : undefined;
    }
    case "ElementAttached":
    case "ElementDetached":
      return el && [parentAgain(b, el.id, el.parent, e.parent)];
    case "ElementGathered":
    case "ElementScattered":
      return el && [groupAgain(b, el.id, el.group, e.group)];
    // The card seen before goes back on top (T460).
    case "ElementTopped":
      return [{ event: "ElementTopped", board: b, id: e.was, group: e.group, was: e.id }];
    case "LinkNotesMoved":
      return [
        { event: "LinkNotesMoved", board: b, src: e.newSrc, dst: e.newDst, newSrc: e.src, newDst: e.dst },
      ];
    // A note, a reply, a thread closed or opened: each is taken back by its author (T453).
    case "NoteAdded":
      return [withdrawn(b, e)];
    case "NoteRestored":
      return [withdrawn(b, e.note)];
    case "NoteWithdrawn": {
      const note = board.notes.find((n) => n.id === e.id);
      return note && [{ event: "NoteRestored", board: b, note: { ...note } }];
    }
    case "NoteResolved":
      return [{ event: "NoteReopened", board: b, id: e.id }];
    case "NoteReopened":
      return [{ event: "NoteResolved", board: b, id: e.id }];
    default:
      return undefined;
  }
}

/** Files what would take `e` back on its author's trail. Call it once `e` is applied. */
export function remember(board: Board, e: Happened, inverse: BoardEvent[]): void {
  const whose = whoseTrail(e);
  const trail = board.trails[whose] ?? { undo: [], redo: [] };
  board.trails[whose] = trail;
  // An undo moves a gesture from `undo` to `redo`; a redo moves it back; a new gesture closes the way forward.
  const [from, to] = e.undoes !== undefined ? [trail.undo, trail.redo] : [trail.redo, trail.undo];
  const answered = e.undoes ?? e.redoes;

  const open = to.at(-1);
  if (e.joined && open?.seq === e.seq - 1) {
    open.seq = e.seq;
    open.inverse.unshift(...inverse);
    open.name = joinedName(board, open.name, e);
    return;
  }
  // A gesture undone or redone keeps the name of what it first did.
  let name = nameOf(board, e);
  if (answered === undefined) trail.redo.length = 0;
  else {
    const at = from.findLastIndex((gesture) => gesture.seq === answered);
    if (at !== -1) name = from.splice(at, 1)[0]?.name ?? name;
  }
  // Made for the cards another board passes it, in the same gesture (T366): the same undo takes it away after them.
  const made =
    e.event === "ElementRestored" && e.joined && answered === undefined && board.createdSeq === e.seq - 1;
  const away = made ? [{ event: "BoardRemoved", board: board.id, title: board.title } as const] : [];
  to.push({ seq: e.seq, inverse: [...inverse, ...away], name });
  if (to.length > UNDO_DEPTH) to.shift();
}

/**
 * The name of a gesture that `e` joins: a link laid again says so, and a closed thread opened to answer it
 * is the answer (T448, T453). Otherwise the gesture keeps the name of its first event.
 */
function joinedName(board: Board, name: string, e: Happened): string {
  if (e.event === "EdgeAdded") return relaid(name, e) ?? name;
  // Points gathered in one gesture are named together: `gather Q1 Q2 Q3` (T456).
  if (e.event === "ElementGathered") return name.startsWith("gather ") ? `${name} ${e.id}` : name;
  return e.event === "NoteAdded" ? nameOf(board, e) : name;
}

/**
 * What the other authors can no longer take back once `e` is applied.
 *
 * The rule: an undo never overwrites someone else's later change. A gesture whose
 * inverse would write where `e` just wrote is marked blocked, by `e`: its
 * author's undo is refused, and says why, rather than skipping it unseen.
 */
export function supersede(board: Board, e: Happened): void {
  const written = writes(e);
  if (written.length === 0) return;
  const overwritten = (back: BoardEvent): boolean =>
    writesOf(back).some((mine) => written.some((theirs) => clash(mine, theirs)));
  // One pass over each way back (T555).
  const overwrites = (gesture: Gesture): boolean => {
    const over = gesture.inverse.filter(overwritten);
    if (over.length === 0) return false;
    // A folder filed along the way, by an archive (T520), is not what its gesture did: filed again by someone
    // else, the way back forgets it and still takes the cards back.
    const along =
      over.length < gesture.inverse.length && !over.some((back) => back.event !== "BoardFoldered");
    if (along) gesture.inverse = gesture.inverse.filter((back) => !over.includes(back));
    return !along;
  };
  const blocker: Blocker = {
    seq: e.seq,
    actor: e.actor,
    ...(e.author ? { author: e.author } : {}),
    name: nameOf(board, e),
  };
  const mine = whoseTrail(e);
  for (const [whose, trail] of Object.entries(board.trails)) {
    if (whose === mine) continue;
    for (const gesture of [...trail.undo, ...trail.redo])
      if (!gesture.blocked && overwrites(gesture)) gesture.blocked = blocker;
  }
}

/**
 * The card a gesture's way back would write to, that is no longer on the board:
 * taken back anyway, it would write to nothing. Undefined when all are there.
 */
export function goneFrom(board: Board, gesture: Gesture): string | undefined {
  const there = (id: string): boolean => board.elements.some((el) => el.id === id);
  for (const back of gesture.inverse) {
    if (back.event === "ElementRestored" || back.event === "ElementAdded" || ON_NOTES.has(back.event))
      continue;
    const ids = "id" in back ? [back.id] : "src" in back ? [back.src, back.dst] : [];
    const gone = ids.find((id) => !there(id));
    if (gone) return gone;
  }
  return undefined;
}

/** The refused gestures leave their author's trail: the next undo takes the one under them. */
export function leaveBehind(board: Board, who: Who, way: "undo" | "redo", gestures: readonly number[]): void {
  const trail = board.trails[whoseTrail(who)];
  if (trail) trail[way] = trail[way].filter((gesture) => !gestures.includes(gesture.seq));
}

/** Columns renumbered, by an insertion or a move: the places the trails remember follow them. */
export function remapColumns(board: Board, renumber: (col: number) => number): void {
  for (const trail of Object.values(board.trails)) {
    for (const gesture of [...trail.undo, ...trail.redo]) {
      for (const back of gesture.inverse) {
        if (!("col" in back)) continue;
        back.col = renumber(back.col);
        known.delete(back);
      }
    }
  }
}

/**
 * What each way back writes, worked out once (T555): every event asks it of all the other authors' ways back.
 * A way back is changed in place only when its columns are renumbered, which forgets it here.
 */
const known = new WeakMap<BoardEvent, string[]>();

function writesOf(back: BoardEvent): string[] {
  const keys = known.get(back) ?? writes(back);
  known.set(back, keys);
  return keys;
}

/** What an event writes: a property of an element (`E1.label`), all of it (`E1.*`), a link, the title, the order of the columns. */
function writes(e: BoardEvent): string[] {
  switch (e.event) {
    case "BoardRetitled":
      return ["title"];
    case "BoardPurposed":
      return ["purpose"];
    case "BoardFoldered":
      return ["folder"];
    case "LaneNamed":
      return [`lane:${e.lane}.label`];
    case "LaneHinted":
      return [`lane:${e.lane}.hint`];
    case "AxisNamed":
      return [`axis:${e.axis}`];
    case "LaneAdded":
    case "LaneRemoved":
      return [`lane:${e.lane}.*`];
    case "LaneMoved":
      return [`lane:${e.lane}.place`];
    case "ColumnInserted":
    case "ColumnMoved":
      return ["columns"];
    case "ColumnRemoved":
      return ["columns", `col:${e.at}.*`];
    case "ElementRenamed":
      return [`${e.id}.label`];
    case "ElementAnnotated":
      return [`${e.id}.detail`];
    case "ElementMarked":
      return [`${e.id}.done`];
    case "ElementLabeled":
    case "ElementUnlabeled":
      return [`${e.id}.label:${e.label.toLowerCase()}`];
    case "ElementAdded":
      return holds(e);
    case "ElementRestored":
      return [`${e.id}.*`, ...holds(e)];
    case "ElementMoved":
      return [`${e.id}.place`, ...holds(e)];
    case "ElementRenumbered":
      return [`${e.id}.id`, `${e.to}.id`, ...(e.type ? [`${e.to}.type`] : [])];
    case "ElementRemoved":
      return [`${e.id}.*`];
    case "ElementPlaced":
      return [`${e.id}.at`];
    case "ElementAttached":
    case "ElementDetached":
      return [`${e.id}.parent`];
    case "ElementGathered":
    case "ElementScattered":
      return [`${e.id}.group`];
    case "ElementTopped":
      return [`${e.group}.top`];
    case "BoardPlacing":
      return ["placing"];
    case "BoardViewed":
      return ["view"];
    case "EdgeAdded":
    case "EdgeRemoved":
      return [`${e.src}>${e.dst}`];
    default:
      return noteWrites(e);
  }
}

/**
 * What a gesture on the notes writes: a thread whole (its opening note), its replies, or whether it is
 * closed. Taking back a note another author answered or closed since would write over them (T453).
 */
function noteWrites(e: BoardEvent): string[] {
  switch (e.event) {
    case "NoteAdded":
    case "NoteWithdrawn":
      return [threadKey(e)];
    case "NoteRestored":
      return [threadKey(e.note)];
    case "NoteResolved":
    case "NoteReopened":
      return [`thread:${e.id}.closed`];
    default:
      return [];
  }
}

/** A note's place: its thread whole when it opens one, the thread's replies when it answers. */
const threadKey = (note: { id: string; thread?: string }): string =>
  note.thread ? `thread:${note.thread}.replies` : `thread:${note.id}.*`;

/** Where a card goes: its lane and its column, which taking either away would leave it without. */
function holds(e: { id: string; col: number; lane: string }): string[] {
  return [`lane:${e.lane}.holds:${e.id}`, `col:${e.col}.holds:${e.id}`];
}

/**
 * Whether two writes fall on the same place: the same key, or a whole (`E1.*`) and one of its parts. Read
 * without cutting the keys apart (T555): the replay asks it of every way back, at every event.
 */
export function clash(mine: string, theirs: string): boolean {
  if (mine === theirs) return true;
  const [a, b] = [mine.indexOf("."), theirs.indexOf(".")];
  if (onlyDot(mine, a) && onlyDot(theirs, b))
    return a === b && mine.startsWith(theirs.slice(0, b)) && (mine.endsWith(".*") || theirs.endsWith(".*"));
  // A removed element takes its links along: a link is written by whatever removes one of its ends.
  const [whole, link] = theirs.endsWith(".*") ? [theirs, mine] : [mine, theirs];
  return whole.endsWith(".*") && isEnd(link, whole.slice(0, -2));
}

/** Whether the dot at `at` is the key's one dot: `E1.label` has one, `E1.label:version:0.5.0` three. */
const onlyDot = (key: string, at: number): boolean => at !== -1 && key.indexOf(".", at + 1) === -1;

/** Whether `id` is one end of `link` (`src>dst`), or the whole of it. */
const isEnd = (link: string, id: string): boolean =>
  link === id || link.startsWith(`${id}>`) || link.endsWith(`>${id}`) || link.includes(`>${id}>`);

/** The lane that follows `lane` on the board: putting `lane` back before it restores its place. */
function laneAfter(board: Board, lane: string): string | undefined {
  const order = lanesOf(board);
  return order[order.indexOf(lane) + 1];
}

/** The element that follows `el` in stacking order: putting `el` back before it restores its place. */
function after(board: Board, el: Element): string | undefined {
  return board.elements[board.elements.indexOf(el) + 1]?.id;
}
