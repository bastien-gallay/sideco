/**
 * The way back. While the journal is folded, each board keeps, per author, the
 * gestures that author can still take back, each as the events that say the
 * opposite. Undo and redo append those events; nothing is ever rewritten.
 *
 * The trails are a projection like the rest of the board: replaying the journal
 * rebuilds them, so they survive a restart and a reload.
 */
import { type BoardEvent, type Envelope, MADE_UP_SESSION, type Recorded } from "./events.ts";
import { lanesOf } from "./formats.ts";
import { nameOf } from "./gesture-name.ts";
import { membersOf, scatteredByUnlink } from "./groups.ts";
import { kindOf } from "./model.ts";
import { detachedByUnlink } from "./parent.ts";
import { relaid } from "./relink.ts";
import { clash, forget, writes, writesOf } from "./undo-writes.ts";
import type { Board, Element } from "./workspace.ts";

export { clash } from "./undo-writes.ts";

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
  /** Of a command that wrote on several boards: taken back with the gestures of the others (T692). */
  spans?: number;
}

/** Whether a gesture removed its board: taking it back brings the board back (T710). */
export const removedBoard = (gesture: Gesture | undefined): boolean =>
  gesture?.inverse.some((e) => e.event === "BoardRestored") === true;

/** Who undoes, or wrote: the actor, the person behind it through the public host (T471), and the agent's session. */
export type Who = Pick<Envelope, "actor" | "author" | "session">;

/** The change, by another author, that stands in the way of a gesture. */
export type Blocker = Who & { seq: number; name: string };

/**
 * Whose trail a gesture is filed on: its author's, through the public host; else its actor's (T471). An agent's is
 * its session's: two sessions on one project never take back each other's gestures (T610). A session the MCP relay
 * made up lasts one process: its gestures stay on the agent's, so a relay started again still takes them back.
 */
export const whoseTrail = (who: Who): string =>
  who.author ?? (who.actor === "agent" && own(who.session) ? `agent ${who.session}` : who.actor);

/** The sessions of the agent that can take something back on a board, or put it back (T610). */
export const agentSessions = (board: Board): string[] =>
  Object.entries(board.trails)
    .filter(([whose, trail]) => whose.startsWith("agent ") && trail.undo.length + trail.redo.length > 0)
    .map(([whose]) => whose.slice("agent ".length));

const own = (session: string | undefined): session is string =>
  session !== undefined && session !== "" && !session.startsWith(MADE_UP_SESSION);

export interface Trail {
  undo: Gesture[];
  redo: Gesture[];
}

/** The ways back of a board, by actor; a guest through the public host has one by e-mail (T471), an agent one by session (T610). */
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
 * The top of `group` put back on top, with its card back in the group (T673, T674): none where `el` is not that top.
 * A redo takes back the mark of the card seen in its place only where that card had one: one on top for being the
 * oldest is left unmarked, as the gesture left it.
 */
function topAgain(board: Board, el: Element, group: string | undefined): BoardEvent[] {
  const [top, next] = membersOf(board, group);
  if (group === undefined || el.topped === undefined || top?.id !== el.id) return [];
  const was = next?.topped === undefined ? el.id : next.id;
  return [{ event: "ElementTopped", board: board.id, id: el.id, group, was, along: true }];
}

/**
 * A card taken out of its pile goes back in, its top on top (T673). A pile leaves top first, so the cards under it
 * are back before it. Alone in its group, it is no pile: no top to give back.
 */
function scatteredBack(board: Board, el: Element, group: string): BoardEvent[] {
  const back = groupAgain(board.id, el.id, el.group, group);
  return membersOf(board, group).length < 2 ? [back] : [back, ...topAgain(board, el, group)];
}

/**
 * A card gathered into another pile goes back to its own, its top on top (T674). Its pile goes along whole, one card
 * after another: the undo takes them back in the other order, so the last of them put on top is on top again.
 */
function gatheredBack(board: Board, el: Element, group: string): BoardEvent[] {
  const back = groupAgain(board.id, el.id, el.group, group);
  return [back, ...topAgain(board, el, el.group)];
}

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
    case "BoardOriginSet":
      return [{ event: "BoardOriginSet", board: b, origin: board.origin ?? "" }];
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
      return point?.group ? scatteredBack(board, point, point.group) : undefined;
    }
    case "ElementAttached":
    case "ElementDetached":
      return el && [parentAgain(b, el.id, el.parent, e.parent)];
    case "ElementGathered":
      return el && gatheredBack(board, el, e.group);
    case "ElementScattered":
      return el && scatteredBack(board, el, e.group);
    // The card seen before goes back on top (T460).
    case "ElementTopped":
      return [
        {
          event: "ElementTopped",
          board: b,
          id: e.was,
          group: e.group,
          was: e.id,
          ...(e.along && { along: e.along }),
        },
      ];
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
    // Joined by the hub to the gesture before it, a renaming's board keeps its mark (T692).
    open.spans ??= e.spans;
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
  to.push({ seq: e.seq, inverse: [...inverse, ...away], name, spans: e.spans });
  if (to.length > UNDO_DEPTH) to.shift();
}

/** The events a gesture names by one verb and every id it joins. */
const JOINED_VERB: Partial<Record<Happened["event"], string>> = {
  ElementGathered: "gather",
  NoteResolved: "resolve",
};

/** Whether `e` is an undo or a redo: its gesture has a name already. */
const taken = (e: Happened): boolean => e.undoes !== undefined || e.redoes !== undefined;

/** The ids said in a joined name: past them, how many more (`resolve N1 N2 N5 +2`), as an archive closes dozens. */
const NAMED_IDS = 3;
function named(name: string, id: string): string {
  const [verb = "", ...said] = name.split(" ");
  const more = said.at(-1)?.startsWith("+") ? Number(said.pop()?.slice(1)) : 0;
  return said.length < NAMED_IDS ? [verb, ...said, id].join(" ") : [verb, ...said, `+${more + 1}`].join(" ");
}

/**
 * The name of a gesture that `e` joins: a link laid again says so, and a closed thread opened to answer it
 * is the answer (T448, T453). Otherwise the gesture keeps the name of its first event.
 */
function joinedName(board: Board, name: string, e: Happened): string {
  if (e.event === "EdgeAdded") return relaid(name, e) ?? name;
  // Cards moved by one line to one place, `move T1 T2 --lane done` (T638): their ids before where they went.
  if (e.event === "ElementMoved" && name.startsWith("move ") && !taken(e)) {
    const [ids = "", ...where] = name.split(" --");
    return [named(ids, e.id), ...where].join(" --");
  }
  // Points gathered in one gesture are named together, `gather Q1 Q2 Q3` (T456), and threads closed, `resolve N1 N2` (T618).
  const verb = JOINED_VERB[e.event];
  // Undone or redone, the gesture keeps the name it was given.
  if (verb && "id" in e) return name.startsWith(`${verb} `) && !taken(e) ? named(name, e.id) : name;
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
  // A top given back with its card is no one's choice: it takes no one's way back from them (T674).
  if (e.event === "ElementTopped" && e.along) return;
  const written = writes(e);
  if (written.length === 0) return;
  const overwritten = (back: BoardEvent): boolean =>
    writesOf(back).some((mine) => written.some((theirs) => clash(mine, theirs)));
  // One pass over each way back (T555).
  const overwrites = (gesture: Gesture): boolean => {
    const over = gesture.inverse.filter(overwritten);
    if (over.length === 0) return false;
    // A folder filed along the way, by an archive (T520), or a pile's top put back along with its card (T673, T674), is
    // not what its gesture did: written again by someone else, the way back forgets it and still does the rest.
    const along =
      over.length < gesture.inverse.length &&
      !over.some((back) => back.event !== "BoardFoldered" && back.event !== "ElementTopped");
    if (along) gesture.inverse = gesture.inverse.filter((back) => !over.includes(back));
    return !along;
  };
  const blocker: Blocker = {
    seq: e.seq,
    actor: e.actor,
    ...(e.author ? { author: e.author } : {}),
    ...(e.session ? { session: e.session } : {}),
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
        forget(back);
      }
    }
  }
}

/** The lane that follows `lane` on the board: putting `lane` back before it restores its place. */
function laneAfter(board: Board, lane: string): string | undefined {
  const order = lanesOf(board);
  return order[order.indexOf(lane) + 1];
}

/** The element that follows `el` in stacking order: putting `el` back before it restores its place. */
function after(board: Board, el: Element): string | undefined {
  return board.elements[board.elements.indexOf(el) + 1]?.id;
}
