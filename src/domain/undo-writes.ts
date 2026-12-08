/**
 * What a gesture writes, and whether two writes fall on the same place: what an
 * undo checks so as never to overwrite another author's later change. Out of
 * undo.ts (T561).
 */
import type { BoardEvent } from "./events.ts";

/**
 * What each way back writes, worked out once (T555): every event asks it of all the other authors' ways back.
 * A way back is changed in place only when its columns are renumbered, which forgets it here.
 */
const known = new WeakMap<BoardEvent, string[]>();

export function writesOf(back: BoardEvent): string[] {
  const keys = known.get(back) ?? writes(back);
  known.set(back, keys);
  return keys;
}

/** A way back changed in place (its columns renumbered): what it writes is worked out again. */
export function forget(back: BoardEvent): void {
  known.delete(back);
}

/** What an event writes: a property of an element (`E1.label`), all of it (`E1.*`), a link, the title, the order of the columns. */
export function writes(e: BoardEvent): string[] {
  switch (e.event) {
    case "BoardRetitled":
      return ["title"];
    case "BoardPurposed":
      return ["purpose"];
    case "BoardFoldered":
      return ["folder"];
    case "BoardOriginSet":
      return ["origin"];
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
    default:
      return elementWrites(e);
  }
}

/** What an event on a card, a link or a group writes; else what it writes on the notes. */
function elementWrites(e: BoardEvent): string[] {
  switch (e.event) {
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
