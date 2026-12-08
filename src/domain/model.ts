/**
 * The shape of a workspace: its boards, what they hold, and the sessions that
 * work on them. `workspace.ts` folds the journal into it.
 */
import type { Actor, Point } from "./events.ts";
import type { Session } from "./sessions.ts";
import type { Trails } from "./undo.ts";

export interface Element {
  id: string;
  type: string;
  label: string;
  detail?: string;
  /** What the card stands for is done; absent while it is not. */
  done?: boolean;
  /** Free words shared by every board: `type:bug`, `assignee:bastien`, `release 0.4`. Absent while none. */
  labels?: string[];
  /** The ids it had before it was renumbered, oldest first. Absent while none. */
  formerIds?: string[];
  /** The card it is a part of, by its id: a task's story (T455). Absent while it is no part of one. */
  parent?: string;
  /** The group of cards that say the same, by its id (T456): no direction, each card of it alike. */
  group?: string;
  col: number;
  lane: string;
  /** On a diagram placed by hand, where the card was put; absent while it has no place of its own. */
  at?: Point;
  by: Actor;
  /** When it was put on top of its pile, by the journal's seq (T460): the latest put is the one seen. */
  topped?: number;
  /** The person who added it through the public host, by their e-mail (T477); none, the owner. */
  author?: string;
  addedSeq: number;
  changedSeq: number;
}

export interface Edge {
  src: string;
  dst: string;
  label?: string;
  by: Actor;
  /** A plain relation between the two cards, with no arrow (T332). */
  undirected?: true;
}

/** How the terminal draws a link: `->` from its start to its end, `--` for a plain relation (T332). */
export const arrowOf = (link: { undirected?: true }): string => (link.undirected ? "--" : "->");

/** How the page says a link in words: `→` from its start to its end, `—` for a plain relation (T332). */
export const glyph = (link: { undirected?: boolean }): string => (link.undirected ? "—" : "→");

/** A link's kind, as an event carries it: said only when it has no direction. */
export const kindOf = (link: { undirected?: true } | undefined): { undirected?: true } =>
  link?.undirected ? { undirected: true } : {};

/** Two cards, the link from the first to the second: a link has no id but its pair (T333). */
export interface Pair {
  src: string;
  dst: string;
}

export const samePair = (a: Pair | undefined, b: Pair): boolean => a?.src === b.src && a?.dst === b.dst;

/** A pair as it is written, `T1>T2`: on the command line, and as the page tells a link's discussions. */
export const pairKey = (link: Pair): string => `${link.src}>${link.dst}`;

/** `T1>T2` read as a pair; anything else is no pair. */
export function readPair(said: string | undefined): Pair | undefined {
  const [src, dst, ...more] = said?.split(">") ?? [];
  return src && dst && more.length === 0 ? { src, dst } : undefined;
}

export interface Note {
  id: string;
  text: string;
  /** The element the discussion is about; a reply carries the one of its thread. */
  target?: string;
  /** The note that opened the discussion this one answers. */
  thread?: string;
  /** The link the discussion is about, by its pair, rather than a card (T333). */
  link?: Pair;
  by: Actor;
  /** The person who wrote it through the public host, by the e-mail Access signed for (T315). */
  author?: string;
  seq: number;
  /** When it was written, as the journal recorded it (ISO 8601). */
  at: string;
  resolved: boolean;
}

/** A discussion: the note that opened it, then its replies, in order. Its id is the opening note's. */
export interface Thread {
  id: string;
  target?: string;
  resolved: boolean;
  notes: Note[];
}

export interface Turn {
  to: "agent" | "human";
  /** The session a hand-over to the agent is for; none, and it is for every session the board concerns. */
  target?: string;
  /**
   * The session that handed the turn to the human, when one did: the one the page says waits (T549). Not the
   * board's `writer`, which follows whoever writes on it next.
   */
  by?: string;
  message?: string;
  seq: number;
}

/** An axis of a plan as a board names it: an end left out is the workshop's. */
export interface Axis {
  label: string;
  low?: string;
  high?: string;
}

export interface Board {
  id: string;
  title: string;
  format: string;
  /** The card this board details, by its id, unique in the project (S13): one card, one board. */
  origin?: string;
  /** The lanes this board calls its own way, by lane id; the others keep the name their workshop gives. */
  lanes: Record<string, string>;
  /** The question the board answers, where it asks its own. */
  purpose?: string;
  /** The folder of the project the board is filed in (T520): a name, one level deep. */
  folder?: string;
  /** What a lane stands for, by lane id, where the board says it its own way. */
  hints?: Record<string, string>;
  /** The axes of a plan the board names its own way. */
  axes?: Partial<Record<"x" | "y", Axis>>;
  /** The board's own lanes, in order, once it added, moved or removed one; until then, its workshop's (see `lanesOf`). */
  laneOrder?: string[];
  /** A diagram whose cards stay where they are put, instead of following their links (S344). */
  byHand?: true;
  /** A kanban viewed folded (T457): each story with its tasks under it, in its lane. */
  view?: "folded";
  /** In stacking order: within a cell, earlier elements sit first. */
  elements: Element[];
  edges: Edge[];
  notes: Note[];
  focus: { ids: string[]; reason?: string } | null;
  turn: Turn | null;
  /** Highest number ever used per id prefix: the next minted id is one above. */
  minted: Record<string, number>;
  /** Ids of removed elements. With the ids in use, they are every id ever given: none is given twice. */
  retired: string[];
  /** Per author, the gestures they can still take back on this board, and put back. */
  trails: Trails;
  createdSeq: number;
  changedSeq: number;
  /** The last session whose agent wrote on the board: a hand-over goes to it by default. */
  writer?: string;
}

export interface Workspace {
  /** In the order they were created. */
  boards: Board[];
  /** Removed boards, kept aside as they were: undoing the removal brings one back. */
  removed: Board[];
  sessions: Session[];
  /** Per session, the boards it follows: those it wrote on, and those it said it takes. */
  follows: Record<string, string[]>;
  /** Per session, the boards it let go of: not for it, even when nobody else follows them. */
  left: Record<string, string[]>;
  /** Per key of label, the colour chosen for it by name (S328); a key without one is coloured by chance. */
  colours?: Record<string, string>;
  /** How the journal reads, from where it said so (T464): absent, an older Sideco wrote it. */
  version?: number;
  seq: number;
}
