/**
 * The digest's replay of the journal, in pieces: the journal folded up to what
 * the reader knows, then advanced event by event, telling those of the actor
 * after that point. Each piece is a plain function of what it is handed; a
 * caller that keeps a fold between calls (T588) owns it.
 */

import { cancelledOut } from "./cancelled.ts";
import { freshPending, type Net, type Pending, step } from "./digest-net.ts";
import type { Actor, Recorded } from "./events.ts";
import { emptyWorkspace, type Workspace } from "./workspace.ts";

/** The journal folded so far: the workspace, what is pending to tell, and the events folded. */
export interface Fold {
  ws: Workspace;
  p: Pending;
  done: number;
  /** The seq of the last event folded, to see the journal still holds it. */
  last: number | undefined;
}

/** What `by` changed after `after`, net of back-and-forth: the whole journal replayed. */
export function netChanges(events: readonly Recorded[], after: number, by: Actor): Net {
  const fold = foldUpTo(events, firstAfter(events, after));
  advance(fold, events, by, cancelledOut(events, after, by));
  return netOf(fold);
}

/** The index of the first event after `after`: the journal's seqs only grow, and `after` is near its end. */
export function firstAfter(events: readonly Recorded[], after: number): number {
  return events.findLastIndex((e) => e.seq <= after) + 1;
}

/** The events before `next` folded: what the reader knows, none of it told. */
export function foldUpTo(events: readonly Recorded[], next: number): Fold {
  const fold: Fold = { ws: emptyWorkspace(), p: freshPending(), done: 0, last: undefined };
  foldOn(fold, events, next);
  return fold;
}

/** A fold carried on to `next`, as the reader comes to know more (T654): the events between folded, none told. */
export function foldOn(fold: Fold, events: readonly Recorded[], next: number): void {
  for (let i = fold.done; i < next; i++) {
    const e = events[i];
    if (e) step(fold.p, fold.ws, e, { quiet: false, mine: false, known: true }, events, i);
  }
  fold.done = Math.max(fold.done, next);
  fold.last = events[fold.done - 1]?.seq;
}

/** A fold to go on from, the one handed staying as it is. */
export function branch(fold: Fold): Fold {
  return { ...structuredClone({ ws: fold.ws, p: fold.p }), done: fold.done, last: fold.last };
}

/** The fold advanced to the journal's end: each event of `by` told, unless `silent` cancels it out. */
export function advance(fold: Fold, events: readonly Recorded[], by: Actor, silent: Set<number>): void {
  for (let i = fold.done; i < events.length; i++) {
    const e = events[i];
    if (!e) continue;
    const quiet = silent.has(e.seq);
    step(fold.p, fold.ws, e, { quiet, mine: e.actor === by && !quiet, known: false }, events, i);
  }
  fold.done = events.length;
  fold.last = events.at(-1)?.seq;
}

/** What the fold has to tell: its workspace and its `gone` are the fold's own, good until it advances again. */
export function netOf(fold: Fold): Net {
  const { ws, p } = fold;
  const turns = [...p.entries.values()].flatMap(({ change }) => (change.kind === "passed" ? [change] : []));
  const words = [...new Set(turns.flatMap((turn) => (turn.message ? [turn.message] : [])))];
  return { ws, entries: [...p.entries.values()], gone: p.gone, passed: turns.length > 0, words };
}
