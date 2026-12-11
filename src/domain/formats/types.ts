/**
 * What a workshop format is made of, and the small helpers every workshop writes
 * itself with. The workshops live beside this file, one each; `../formats.ts` lists them.
 */
import type { Text } from "../i18n.ts";

/** How semantic positions become geometry. */
export type LayoutKind =
  /** Rows are element types, columns are steps in time (`col`). */
  | "timeline"
  /** Columns are named lanes; elements stack in each. */
  | "columns"
  /** Positions follow the edges: a layered, top-down graph. */
  | "graph"
  /** Participants in columns, each with its lifeline; messages in rows, drawn as arrows across (S371). */
  | "sequence";

/** `sticky` is a paper note, `sharp` a square-cornered alarm, `box` a process step. */
/** C4's (S449): `person` a silhouette, `cylinder` a database, `external` a box shaded in its tone. */
export type Shape = "sticky" | "sharp" | "box" | "pill" | "diamond" | "person" | "cylinder" | "external";

export interface ElementType {
  id: string;
  label: Text;
  /** Ids are minted as `<prefix><n>`: E1, C2. One letter per concept in the whole project (formats.test.ts), never `N`. */
  prefix: string;
  fill: string;
  ink: string;
  shape: Shape;
  /** One line for the palette tooltip and the agent's guidance. */
  hint: Text;
  /** Only for `columns` layouts: the lane a card of this kind goes to when none is said, if the board has it. */
  home?: string;
  /** The kind a card of this one leads to: the page offers, by `label`, to make one from it, linked. */
  leadsTo?: {
    type: string;
    label: Text;
    /** The card made is a part of this one, counted done among its parts: a kanban's task of a story (S323). */
    splits?: true;
  };
  /** Only for `sequence` layouts: a card of this kind is a message, drawn as an arrow from its sender to its receiver, dashed for a return. */
  arrow?: "solid" | "dashed";
  /** The kinds a card of this one holds: attached to it, they are drawn inside it, as a frame round them (S456). */
  frames?: string[];
  /** A card of this kind linked to another of it says the same: a retro's observations, gathered as one idea (S327). */
  gathers?: true;
  /**
   * The letters the kind minted before, oldest first: a card made then keeps its id
   * until `sideco renumber --all`, and one may still be chosen while no kind of the
   * format holds it now.
   */
  formerPrefixes?: string[];
  /** The names the kind had before: a journal written then is read under this one, and `add` still takes them. */
  formerIds?: string[];
  /** On a format drawn in outline: this kind's colour on a dark page, as legible there as `fill` is on white. */
  dark?: string;
}

/** How a graph's cards are drawn when they are not stickies: as c4model draws them now. */
export interface Look {
  /** An outline in the kind's colour on the page, the words in that colour too, the name in bold. */
  outline: true;
  /**
   * The kind written under the name, in brackets: C4 asks every element to say what
   * it is. A workshop of one kind leaves it out, where it would only repeat itself.
   */
  kinds: boolean;
  /** Wide enough, and lines enough, for the whole of a description. */
  width: number;
  blurbLines: number;
}

export interface Lane {
  id: string;
  label: Text;
  /** What the lane stands for, under its name, when the name alone does not say it. */
  hint?: Text;
}

/**
 * Lanes laid as the cells of a plan, row after row: `perRow` lanes side by
 * side, `abreast` cards side by side in a cell, and a name for each axis.
 */
export interface Grid {
  perRow: number;
  abreast: number;
  /** What grows from left to right. */
  x: Text;
  /** What grows from bottom to top. */
  y: Text;
  /** The words for the two ends of an axis: where it starts, where it ends. */
  low: Text;
  high: Text;
}

/**
 * A workshop's folded guide (T530): what it is for, how a session runs, and what to ask Claude to start one. An
 * invitation rather than a recipe. In English for now, its single source; the docs may quote it.
 */
export interface Guide {
  what: string;
  how: readonly string[];
  /** Said to Claude, in the user's words, to start such a board. */
  ask: string;
}

export interface Format {
  id: string;
  name: Text;
  /** The question this workshop answers, shown when choosing a format. */
  purpose: Text;
  /** How to run the workshop, folded under its question in the palette (T530). */
  guide: Guide;
  layout: LayoutKind;
  types: readonly ElementType[];
  /** On a diagram, the kind of a card put on a link from the page, and the words that offer it (T684, T693): none, no "+" on its links. */
  insert?: { type: string; label: Text };
  /** For `columns` layouts, and the lanes a `sliced` kind goes in, across a timeline. */
  lanes: readonly Lane[];
  /** Only for `columns` layouts: the lanes are the cells of a plan. */
  grid?: Grid;
  /** Only for `columns` layouts: each board adds, moves and removes its own lanes, starting from these. */
  ownLanes?: true;
  /** With `ownLanes`: a card in the last lane is done, and wears no other mark. */
  doneLast?: true;
  /**
   * Only for `timeline` layouts: the kinds, first rows of the board, that say
   * where a step belongs. The first runs on into the steps after it; the page
   * keeps them in sight under the step numbers once they have scrolled away.
   */
  backbone?: readonly string[];
  /**
   * Only for `timeline` layouts: the kind of the last row, which goes in the
   * board's lanes across its columns: what ships first is above (T404).
   */
  sliced?: string;
  /**
   * Only for `graph` layouts: a card shows its detail under its name, as prose, the
   * start of it as C4 shows a description, or as a list, one item a line from the
   * left, as a class shows its properties (T410).
   */
  describes?: "prose" | "list";
  /**
   * Only for `graph` layouts: a link is a relation, not a step. One that goes back
   * along another is its answer, drawn beside it, not a loop round the board.
   */
  relations?: true;
  /** Only for `graph` layouts: cards drawn other than as stickies. */
  look?: Look;
  /**
   * The notation asks a diagram for a title and a key: what the diagram is, said
   * before the board's title when it leaves the page, with its kinds named under it.
   */
  framed?: Text;
}

export const t = (en: string, fr: string): Text => ({ en, fr });

export const DARK = "#1F2328";
export const LIGHT = "#FFFFFF";
