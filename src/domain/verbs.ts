/**
 * The verbs of the cards, their links and their notes, once for the command line
 * and the MCP tools (T391): each builds the command on the wire from arguments
 * named as the tools name them (card, cards, title, detail, edge, to_board…). The
 * wire's own words (label, id, edgeLabel) live here only. The command line names
 * its positional arguments and its flags, then calls the same build; `parseCommand`
 * checks what comes out, on both ways.
 *
 * Known limit: focus and pass, which the MCP says through sideco_turn, are not here.
 */

import { CommandError } from "./commands.ts";
import { type Pair, readPair } from "./model.ts";

/** The arguments of a verb, by name. */
export type Named = Record<string, unknown>;

/** The raw command a verb stands for, on the board it acts on. */
export type Build = (args: Named, board: string) => Record<string, unknown>;

/** What a note is on: a card by its id, or a link by its pair, `T1>T2` (T333). */
function onWhat(on: string | undefined): { target?: string; link?: Pair } {
  const link = readPair(on);
  return link ? { link } : { target: on };
}

/** A word given, or undefined: an empty string says nothing, on the command line as to a tool. */
export const text = (args: Named, key: string): string | undefined =>
  typeof args[key] === "string" && args[key] !== "" ? args[key] : undefined;
const integer = (args: Named, key: string): number | undefined =>
  typeof args[key] === "number" ? args[key] : undefined;
const yesOrNo = (args: Named, key: string): boolean | undefined =>
  typeof args[key] === "boolean" ? args[key] : undefined;
const strings = (args: Named, key: string): unknown => (Array.isArray(args[key]) ? args[key] : undefined);
const card = (args: Named) => text(args, "card");
/** A link said as its two ends, `[start, end]`, as the command takes it; refused said otherwise. */
const link = (args: Named, key: string): unknown => {
  const ends = args[key];
  if (ends === undefined) return undefined;
  if (!Array.isArray(ends) || ends.length !== 2)
    throw new CommandError(`\`${key}\` takes the link's two ends, [start, end]`);
  return { src: ends[0], dst: ends[1] };
};

/** The cards sent to another board: the list, else the one card. */
export const cardsOf = (args: Named): unknown => {
  const one = card(args);
  return strings(args, "cards") ?? (one === undefined ? undefined : [one]);
};

/** To another board, as `sideco move|copy ID… --to-board B [--lane L]` (T399); `copy` needs one. */
function toBoard(
  kind: "transfer" | "copy",
  verb: string,
  args: Named,
  board: string,
): Record<string, unknown> {
  const to = text(args, "to_board");
  if (to === undefined) throw new CommandError(`${verb} to another board needs to_board`);
  return { kind, board, ids: cardsOf(args), to, lane: text(args, "lane") };
}

const ends = (args: Named) => ({ src: text(args, "src"), dst: text(args, "dst") });

/** relink moves one end of the link: its start to `from`, or its arrow to `to`. */
function relink(args: Named, board: string): Record<string, unknown> {
  const from = text(args, "from");
  const to = text(args, "to");
  if ((from === undefined) === (to === undefined))
    throw new CommandError("relink moves one end: give from (the new start) or to (the new arrow), not both");
  return { kind: "relink", board, ...ends(args), end: from ? "src" : "dst", to: from ?? to };
}

const add: Build = (args, board) => ({
  kind: "add",
  board,
  type: text(args, "type"),
  label: text(args, "title"),
  id: text(args, "id"),
  col: integer(args, "col"),
  lane: text(args, "lane"),
  detail: text(args, "detail"),
  before: text(args, "before"),
  from: text(args, "from"),
  between: link(args, "between"),
  edgeLabel: text(args, "edge"),
  alias: text(args, "alias"),
});

const move: Build = (args, board) => {
  // Two commands sent as one gesture (T366): sideco_cards' move, or `sideco move --to-new-board`, alone.
  if (text(args, "to_new_board") !== undefined)
    throw new CommandError("move to a new board runs alone: not in a batch");
  return text(args, "to_board") === undefined
    ? {
        kind: "move",
        board,
        id: card(args),
        col: integer(args, "col"),
        lane: text(args, "lane"),
        before: text(args, "before"),
      }
    : toBoard("transfer", "move", args, board);
};

/** The verbs both ways share, by the name the command line and the tools give them. */
export const VERBS = {
  add,
  rename: (args, board) => ({ kind: "rename", board, id: card(args), label: text(args, "title") }),
  // An empty detail clears it, as `sideco detail E1 ""` does.
  detail: (args, board) => ({ kind: "annotate", board, id: card(args), detail: args.detail }),
  move,
  copy: (args, board) => toBoard("copy", "copy", args, board),
  rm: (args, board) => ({ kind: "remove", board, id: card(args) }),
  done: (args, board) => ({ kind: "mark", board, id: card(args), done: true }),
  undone: (args, board) => ({ kind: "mark", board, id: card(args), done: false }),
  label: (args, board) => ({ kind: "label", board, id: card(args), labels: strings(args, "labels") }),
  unlabel: (args, board) => ({ kind: "unlabel", board, id: card(args), labels: strings(args, "labels") }),
  link: (args, board) => ({
    kind: "link",
    board,
    ...ends(args),
    label: text(args, "label"),
    undirected: yesOrNo(args, "undirected"),
    alias: text(args, "alias"),
  }),
  unlink: (args, board) => ({ kind: "unlink", board, ...ends(args) }),
  attach: (args, board) => ({ kind: "attach", board, id: card(args), parent: text(args, "parent") }),
  detach: (args, board) => ({ kind: "detach", board, id: card(args) }),
  // The card takes another kind, and the next id of its letter or the one given (T463).
  retype: (args, board) => ({
    kind: "renumber",
    board,
    id: card(args),
    type: text(args, "type"),
    to: text(args, "new_id"),
  }),
  // Points that say the same, one group (T456).
  gather: (args, board) => ({ kind: "gather", board, ids: cardsOf(args) }),
  ungather: (args, board) => ({ kind: "ungather", board, id: card(args) }),
  top: (args, board) => ({ kind: "top", board, id: card(args) }),
  reverse: (args, board) => ({ kind: "reverse", board, ...ends(args) }),
  relink,
  note: (args, board) => ({
    kind: "note",
    board,
    text: text(args, "text"),
    ...onWhat(card(args)),
    alias: text(args, "alias"),
  }),
  reply: (args, board) => ({ kind: "reply", board, to: text(args, "note"), text: text(args, "text") }),
  // Every open thread of the board, by `all` (T618); one, by its note.
  resolve: (args, board) => {
    if (!yesOrNo(args, "all")) return { kind: "resolve", board, id: text(args, "note") };
    if (text(args, "note") !== undefined) throw new CommandError("resolve takes a note or all, not both");
    return { kind: "resolve-all", board };
  },
  unresolve: (args, board) => ({ kind: "unresolve", board, id: text(args, "note") }),
  // A column of a timeline, or a run of them, as an activity with its steps (T416).
  "move-col": (args, board) => ({
    kind: "move-column",
    board,
    from: column(args, "col"),
    count: integer(args, "count"),
    to: column(args, "to_col"),
  }),
  // An empty column of a timeline, inserted or removed (T665: one table for the shell and the tools).
  "insert-col": (args, board) => ({ kind: "insert-column", board, at: integer(args, "col") }),
  "rm-col": (args, board) => ({ kind: "remove-column", board, at: integer(args, "col") }),
  // Where a card stands on a Snap diagram, and whether the board is laid out by hand.
  place: (args, board) => ({
    kind: "place",
    board,
    cards: [{ id: card(args), x: integer(args, "x"), y: integer(args, "y") }],
  }),
  placing: (args, board) => ({ kind: "placing", board, byHand: placingOf(args) }),
} satisfies Record<string, Build>;

/** A column a verb cannot go without, refused in the tool's word for it: the wire's `from` or `to` is no tool's. */
function column(args: Named, key: string): number {
  const at = integer(args, key);
  if (at === undefined) throw new CommandError(`\`${key}\` must be a whole number from 1`, key);
  return at;
}

/** `hand` or `auto`, the words of `sideco placing`: a board laid out by hand, or by its workshop. */
function placingOf(args: Named): boolean {
  const said = text(args, "placing");
  if (said !== "hand" && said !== "auto") throw new CommandError("`placing` must be hand or auto", "placing");
  return said === "hand";
}

export type Verb = keyof typeof VERBS;
