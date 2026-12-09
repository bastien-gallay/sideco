/**
 * What Claude would be told now, for the page: the digest it will read, as the
 * marks and the count show it. The page asks at each paint, and a panel sliding
 * open paints at each frame (T588); the journal holds some 90 000 events. The
 * journal up to what a session has read is folded once; the events after it
 * advance a copy in place as they arrive, and a paint with no new event gets the
 * digest already told.
 */

import { cancelledOut } from "../domain/cancelled.ts";
import { type Changes, describeChanges, describeNet } from "../domain/digest.ts";
import { advance, branch, type Fold, firstAfter, foldUpTo, netOf } from "../domain/digest-replay.ts";
import type { Recorded } from "../domain/events.ts";
import type { Session } from "../domain/sessions.ts";

/** One session's replay: the journal as it has read it, the fold gone on from it, and the digest last told. */
interface Replay {
  known: Fold;
  now: Fold;
  /** The seqs told as cancelled out when `now` was advanced. */
  silent: Set<number>;
  told?: { length: number; last: number | undefined; changes: Changes };
}

/** The replays of one journal, one per point a session has read up to, the least used let go. */
class Replays {
  private events: readonly Recorded[] | undefined;
  private readonly byAfter = new Map<number, Replay>();

  constructor(private readonly kept: number) {}

  changes(events: readonly Recorded[], after: number): Changes {
    // A journal fetched again, or its past prepended, is another journal; an empty one is being fetched.
    if (events.length === 0) return describeChanges(events, after);
    if (events !== this.events) {
      this.events = events;
      this.byAfter.clear();
    }
    const replay = this.replayAt(events, after);
    const last = events.at(-1)?.seq;
    if (replay.told?.length === events.length && replay.told.last === last) return replay.told.changes;
    // The undos that cancel out are among the reader's own gestures, after what they know; one begun before is not.
    let from = replay.known.done;
    while (joined(events[from])) from++;
    const silent = cancelledOut(events.slice(from), after, "human");
    if (!stands(replay, silent) || joined(events[replay.now.done])) replay.now = branch(replay.known);
    replay.silent = silent;
    advance(replay.now, events, "human", silent);
    const changes = describeNet(netOf(replay.now), events);
    replay.told = { length: events.length, last, changes };
    return changes;
  }

  private replayAt(events: readonly Recorded[], after: number): Replay {
    const kept = this.byAfter.get(after);
    this.byAfter.delete(after);
    const still = kept && events[kept.now.done - 1]?.seq === kept.now.last;
    const known = still ? kept.known : foldUpTo(events, firstAfter(events, after));
    const replay = still ? kept : { known, now: branch(known), silent: new Set<number>() };
    this.byAfter.set(after, replay);
    for (const old of this.byAfter.keys()) if (this.byAfter.size > this.kept) this.byAfter.delete(old);
    return replay;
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

/** Two sessions are told about on a paint: the one chosen and the board's reader; a few more are kept. */
const replays = new Replays(4);

/**
 * What the agent would be told now: the same digest it will read. Without a session, nothing was read yet. The
 * journal grows only at its end; replaced, as by its past prepended, it is another array and folded anew.
 */
export function pendingChanges(events: readonly Recorded[], session: Session | undefined): Changes {
  return replays.changes(events, session?.deliveredUpTo ?? 0);
}
