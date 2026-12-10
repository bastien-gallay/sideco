/**
 * What a reader would be told, kept from one asking to the next (T588): the journal up to what each reader has read
 * is folded once; the events after it advance a copy in place as they arrive, and an asking with no new event gets
 * the digest already told. The page asks at each paint; the companion, at each hook (T654).
 */

import { cancelledOut } from "./cancelled.ts";
import { type Changes, describeNet } from "./digest.ts";
import {
  advance,
  branch,
  type Fold,
  firstAfter,
  foldOn,
  foldUpTo,
  netChanges,
  netOf,
} from "./digest-replay.ts";
import type { Recorded } from "./events.ts";

/** One session's replay: the journal as it has read it, the fold gone on from it, and the digest last told. */
interface Replay {
  known: Fold;
  now: Fold;
  /** The seqs told as cancelled out when `now` was advanced. */
  silent: Set<number>;
  told?: { length: number; last: number | undefined; upTo: number | undefined; changes: Changes };
}

/** The replays of one journal, one per point a session has read up to, the least used let go. */
export class Replays {
  private events: readonly Recorded[] | undefined;
  private readonly byAfter = new Map<number, Replay>();

  constructor(private readonly kept: number) {}

  /** `whole`: the journal `events` were read from, when they are a reader's part of it; its end is what is told up to. */
  changes(events: readonly Recorded[], after: number, whole: readonly Recorded[] = events): Changes {
    // A journal fetched again, or its past prepended, is another journal; an empty one is being fetched.
    if (events.length === 0) return describeNet(netChanges(events, after, "human"), whole);
    if (events !== this.events) {
      this.events = events;
      this.byAfter.clear();
    }
    const replay = this.replayAt(events, after);
    const last = events.at(-1)?.seq;
    const upTo = whole.at(-1)?.seq;
    const { told } = replay;
    if (told?.length === events.length && told.last === last && told.upTo === upTo) return told.changes;
    // The undos that cancel out are among the reader's own gestures, after what they know; one begun before is not.
    let from = replay.known.done;
    while (joined(events[from])) from++;
    const silent = cancelledOut(events.slice(from), after, "human");
    if (!stands(replay, silent) || joined(events[replay.now.done])) replay.now = branch(replay.known);
    replay.silent = silent;
    advance(replay.now, events, "human", silent);
    const changes = describeNet(netOf(replay.now), whole);
    replay.told = { length: events.length, last, upTo, changes };
    return changes;
  }

  private replayAt(events: readonly Recorded[], after: number): Replay {
    const kept = this.byAfter.get(after);
    this.byAfter.delete(after);
    const still = kept && events[kept.now.done - 1]?.seq === kept.now.last;
    const replay = still ? kept : { known: this.knownAt(events, after), silent: new Set<number>() };
    if (!still) Object.assign(replay, { now: branch(replay.known) });
    this.byAfter.set(after, replay as Replay);
    for (const old of this.byAfter.keys()) if (this.byAfter.size > this.kept) this.byAfter.delete(old);
    return replay as Replay;
  }

  /**
   * The journal folded up to what the reader knows: a reader read on from a point kept goes on from its fold, as
   * a session does at each hook that tells it something (T654); else folded from the start.
   */
  private knownAt(events: readonly Recorded[], after: number): Fold {
    const next = firstAfter(events, after);
    const earlier = [...this.byAfter].filter(
      ([at, r]) => at < after && r.known.done <= next && events[r.known.done - 1]?.seq === r.known.last,
    );
    const [at, from] = earlier.sort(([a], [b]) => b - a)[0] ?? [];
    if (at === undefined || !from) return foldUpTo(events, next);
    // A copy: the reader it was kept for may not have read on, as another session sharing these boards.
    const known = branch(from.known);
    foldOn(known, events, next);
    return known;
  }
}

/** Whether the events folded keep the standing they were told with: an undo since may cancel one out. */
function stands(replay: Replay, silent: Set<number>): boolean {
  const upTo = replay.now.last ?? 0;
  for (const seq of silent) if (seq <= upTo && !replay.silent.has(seq)) return false;
  for (const seq of replay.silent) if (!silent.has(seq)) return false;
  return true;
}

/**
 * An event that goes on a gesture already folded: a run of columns is told by looking at the moves that follow
 * its first, so the gesture is told again from the journal as the reader knows it.
 */
const joined = (e: Recorded | undefined): boolean => e !== undefined && "joined" in e && e.joined === true;

/** Which boards a reader is told about, and a key that is the same while they are the same (T654). */
export interface Reader {
  key: string;
  reads: (board: string) => boolean;
}

/** A reader's part of the journal, the events of the boards it reads, grown as the journal grows. */
interface Part {
  read: Recorded[];
  seen: number;
  last: number | undefined;
  replays: Replays;
}

/**
 * What each reader of a journal would be told, kept (T654): the companion tells a session about the boards it
 * concerns only, at each hook. Each set of boards read keeps its part of the journal, grown by the events that
 * arrive, and the replays of that part, one a reading point; another set is another part, read from the start once.
 * Each part holds the journal's references and two workspaces a reading point: `kept` parts and points at most,
 * the least used let go.
 */
export class Readings {
  private source: readonly Recorded[] | undefined;
  private readonly parts = new Map<string, Part>();

  constructor(private readonly kept: number) {}

  changes(events: readonly Recorded[], after: number, reader: Reader): Changes {
    if (events !== this.source) {
      this.source = events;
      this.parts.clear();
    }
    const part = this.partOf(events, reader.key);
    for (let i = part.seen; i < events.length; i++) {
      const e = events[i];
      if (e && (!("board" in e) || reader.reads(e.board))) part.read.push(e);
    }
    part.seen = events.length;
    part.last = events.at(-1)?.seq;
    return part.replays.changes(part.read, after, events);
  }

  /** The part kept for this set of boards, if the journal still holds what it read; else one from the start. */
  private partOf(events: readonly Recorded[], key: string): Part {
    const kept = this.parts.get(key);
    this.parts.delete(key);
    const still = kept && events[kept.seen - 1]?.seq === kept.last;
    const part = still ? kept : { read: [], seen: 0, last: undefined, replays: new Replays(this.kept) };
    this.parts.set(key, part);
    for (const old of this.parts.keys()) if (this.parts.size > this.kept) this.parts.delete(old);
    return part;
  }
}
