/**
 * Undo and redo, decided: the way back a board kept for an author, taken, refused
 * when the other author changed it since, or taken anyway when the human says so.
 */
import { CommandError } from "./commands.ts";
import type { Actor, BoardEvent } from "./events.ts";
import { type Gesture, goneFrom, type Who, whoseTrail } from "./undo.ts";
import type { Board } from "./workspace.ts";

/** The events an undo or a redo appends; `refused` when it is a refusal, said. */
export interface Reversal {
  events: BoardEvent[];
  refused?: string;
}

/**
 * Undo and redo say again what the board kept as the way back, marked with the
 * gesture they answer. On a removed board, the only thing to take back is the removal.
 */
/**
 * A board an undo takes away, made for cards moved to it (T366), holds only them and their notes: anything else
 * written there since would go with it, so the undo is refused.
 */
function keepsMore(board: Board, inverse: readonly BoardEvent[], kind: string): void {
  const taken = new Set(inverse.flatMap((back) => (back.event === "ElementRemoved" ? [back.id] : [])));
  // Only the board made for cards: a board removed by hand, redone, goes as it is.
  if (taken.size === 0 || !inverse.some((back) => back.event === "BoardRemoved")) return;
  const onTaken = (target: string | undefined) => target?.split(">").every((id) => taken.has(id)) === true;
  const more = [
    ...board.elements.filter((el) => !taken.has(el.id)).map((el) => el.id),
    ...board.notes.filter((note) => !onTaken(note.target)).map((note) => note.id),
  ];
  if (more.length > 0)
    throw new CommandError(
      `nothing to ${kind} for now on "${board.id}": the board would go with ${more.join(", ")}`,
    );
}

export function reverse(
  board: Board,
  live: boolean,
  cmd: { kind: "undo" | "redo"; ifChanged?: "overwrite" | "keep" },
  who: Who,
): Reversal {
  const trail = board.trails[whoseTrail(who)]?.[cmd.kind] ?? [];
  const gesture = trail.at(-1);
  if (!gesture || (!live && gesture.inverse[0]?.event !== "BoardRestored")) {
    throw new CommandError(`nothing to ${cmd.kind} on "${board.id}"`);
  }
  const anyway = cmd.ifChanged === "overwrite";
  if (anyway && who.actor !== "human") throw new CommandError("only the human undoes anyway");
  if (live && gesture.blocked && !anyway) {
    const refusal = refuseUndo(board, cmd.kind, trail, who);
    // Kept as the human chose: the refusal is written, and is no error to answer.
    return cmd.ifChanged === "keep" ? { events: refusal.events } : refusal;
  }
  const gone = live && anyway ? goneFrom(board, gesture) : undefined;
  if (gone) throw new CommandError(`cannot undo anyway on "${board.id}": ${gone} is gone`);
  // A lane goes away only empty: one that got cards since cannot be taken back.
  for (const back of gesture.inverse) {
    if (back.event !== "LaneRemoved") continue;
    if (board.elements.some((el) => el.lane === back.lane))
      throw new CommandError(
        `nothing to ${cmd.kind} for now on "${board.id}": column ${back.lane} has cards now`,
      );
  }
  if (live) keepsMore(board, gesture.inverse, cmd.kind);
  const answers = cmd.kind === "undo" ? { undoes: gesture.seq } : { redoes: gesture.seq };
  return { events: gesture.inverse.map((e): BoardEvent => ({ ...e, ...answers })) };
}

const WHO: Record<Actor, string> = { human: "the human", agent: "Claude", system: "the system" };

/**
 * The gestures on top of the trail that the other author changed since: the undo
 * refuses them all at once, names them and what changed them, and says what the
 * next undo takes back. Modelled on `git revert`: a conflict stops, and says so.
 */
function refuseUndo(board: Board, way: "undo" | "redo", trail: readonly Gesture[], who: Who): Reversal {
  let below = trail.length;
  while (below > 0 && trail[below - 1]?.blocked) below--;
  const refused = trail.slice(below).reverse();
  const blocker = refused[0]?.blocked;
  if (!blocker) throw new CommandError(`nothing to ${way} on "${board.id}"`);
  const next = trail[below - 1];
  const named = refused.map((g) => `seq ${g.seq} (${g.name})`).join(", ");
  const whose = refused.length === 1 ? `your gesture ${named} was` : `your gestures ${named} were`;
  const then = next
    ? `the next ${way} takes back seq ${next.seq} (${next.name})`
    : `nothing left to ${way} on "${board.id}"`;
  return {
    events: [
      {
        event: "UndoRefused",
        board: board.id,
        way,
        gestures: refused.map((g) => g.seq),
        by: blocker.actor,
        ...(blocker.author ? { byAuthor: blocker.author } : {}),
        at: blocker.seq,
      },
    ],
    refused: `refused: ${whose} changed since by ${blocker.author ?? WHO[blocker.actor]}${elsewhere(blocker, who)} (seq ${blocker.seq}: ${blocker.name}); ${then}`,
  };
}

/** Another session of the agent changed it, not the one that undoes (T610): said, as both are Claude. */
const elsewhere = (blocker: Who, who: Who): string =>
  blocker.actor === "agent" && who.actor === "agent" && blocker.session !== who.session
    ? " in another session"
    : "";
