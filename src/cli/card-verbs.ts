/**
 * The verbs of the cards, their links and their notes, as the command line says
 * them: the ones the MCP tools also have (T391). Each names the words of its line
 * as the tools name them, then builds its command from the same table, verbs.ts;
 * only the shape of the line is checked here.
 */
import { type Named, VERBS, type Verb } from "../domain/verbs.ts";
import { UsageError } from "./args.ts";

/** A command as it goes on the wire; the server validates it. */
export type WireCommand = Record<string, unknown> & { kind: string };

/** What a verb reads its line with: the helpers of `boardAction`. */
export interface Line {
  verb: string;
  positional: readonly string[];
  flags: ReadonlyMap<string, string>;
  target(): string;
  at(index: number): string | undefined;
  need(index: number, what: string): string;
  number(name: string): number | undefined;
  /** Every positional argument is the verb's: none is in excess. */
  useAll(): void;
}

/** The words of a line, named as the tools name them, for the verb of the table. */
type Naming = (l: Line) => Named;

const flag = (l: Line, name: string) => l.flags.get(name);

const add: Naming = (l) => ({
  type: l.need(0, "a type"),
  title: l.need(1, "a title"),
  between: betweenOf(l),
  id: flag(l, "id"),
  col: l.number("col"),
  lane: flag(l, "lane"),
  detail: flag(l, "detail"),
  before: flag(l, "before"),
  from: flag(l, "from"),
  edge: flag(l, "edge"),
  alias: flag(l, "alias"),
});

/** `--between SRC DST`: the link's start as the flag's word, its end the word after it (T683). */
function betweenOf(l: Line): [string, string] | undefined {
  const src = flag(l, "between");
  if (src === undefined) return undefined;
  const dst = l.at(2);
  if (dst === undefined) throw new UsageError('usage: add TYPE "Title" --between SRC DST');
  if (l.flags.has("from"))
    throw new UsageError(
      "--between and --from both link the new card: give one, --between SRC DST (the link to cut) or --from ID (the card it follows)",
    );
  return [src, dst];
}

const one: Naming = (l) => ({ card: l.need(0, "an id") });

const labels: Naming = (l) => {
  l.need(1, "a label");
  l.useAll();
  return { card: l.need(0, "an id"), labels: l.positional.slice(1) };
};

/** Cards to another board, all the positional arguments. */
const elsewhere = (l: Line, verb: string): Named => {
  const to = flag(l, "to-board");
  if (l.positional.length === 0 || to === undefined)
    throw new UsageError(`usage: ${verb} ID... --to-board BOARD [--lane L]`);
  l.useAll();
  return { cards: [...l.positional], to_board: to, lane: flag(l, "lane") };
};

const move: Naming = (l) => {
  if (l.flags.has("to-board")) return elsewhere(l, "move");
  if (l.positional.length < 2 && !["lane", "col", "before"].some((name) => l.flags.has(name)))
    throw new UsageError("`move` needs where to: --lane L, --col N or --before ID");
  return { card: l.need(0, "an id"), col: l.number("col"), lane: flag(l, "lane"), before: flag(l, "before") };
};

const ends: Naming = (l) => ({ src: l.need(0, "a source id"), dst: l.need(1, "a target id") });

const relink: Naming = (l) => {
  const from = flag(l, "from");
  if ((from ?? flag(l, "to")) === undefined || (from !== undefined && l.flags.has("to")))
    throw new UsageError("usage: relink SRC DST --from ID | --to ID");
  return { ...ends(l), from, to: flag(l, "to") };
};

/**
 * `move ID... --lane L | --col N | --before ID` (T638): several cards to one place, as the page moves those chosen
 * together: a move a card, which the line sends as one gesture. Undefined for a line of one card, or to a board.
 */
export function movesOf(l: Line): WireCommand[] | undefined {
  const where = ["lane", "col", "before"].some((name) => l.flags.has(name));
  if (l.positional.length < 2 || !where || l.flags.has("to-board") || l.flags.has("to-new-board"))
    return undefined;
  const before = flag(l, "before");
  if (before !== undefined && l.positional.includes(before))
    throw new UsageError(`--before ${before} is one of the cards moved: name a card that stays`);
  l.useAll();
  const board = l.target();
  const place = { col: l.number("col"), lane: flag(l, "lane"), before };
  return l.positional.map((card) => VERBS.move({ card, ...place }, board) as WireCommand);
}

/** `move-col FROM TO`, or a run, `move-col FIRST-LAST TO` (T416). */
const moveCol: Naming = (l) => {
  const run = /^(\d+)(?:-(\d+))?$/.exec(l.need(0, "the number of the column to move"));
  const to = l.need(1, "the number it takes");
  if (!run || !/^\d+$/.test(to))
    throw new UsageError(`move-col takes whole numbers, got "${run ? to : l.at(0)}"`);
  const [first, last] = [Number(run[1]), Number(run[2] ?? run[1])];
  if (last < first) throw new UsageError("move-col takes a run FIRST-LAST, the first not after the last");
  return { col: first, count: last > first ? last - first + 1 : undefined, to_col: Number(to) };
};

/** `--undirected` lays a plain relation, `--directed` gives the arrow back; neither keeps the link's kind (T332). */
function linkKind(l: Line): boolean | undefined {
  if (l.flags.has("undirected") && l.flags.has("directed"))
    throw new UsageError("link takes --undirected or --directed, not both");
  if (l.flags.has("undirected")) return true;
  return l.flags.has("directed") ? false : undefined;
}

const NAMING: Readonly<Record<Verb, Naming>> = {
  add,
  rename: (l) => ({ card: l.need(0, "an id"), title: l.need(1, "a title") }),
  detail: (l) => ({ card: l.need(0, "an id"), detail: l.at(1) ?? "" }),
  move,
  copy: (l) => elsewhere(l, "copy"),
  rm: one,
  done: one,
  undone: one,
  label: labels,
  unlabel: labels,
  link: (l) => ({ ...ends(l), label: l.at(2), undirected: linkKind(l), alias: flag(l, "alias") }),
  unlink: ends,
  attach: (l) => ({
    card: l.need(0, "the id of the card attached"),
    parent: l.need(1, "the id of its parent"),
  }),
  detach: one,
  retype: (l) => ({ card: l.need(0, "an id"), type: l.need(1, "a type"), new_id: l.at(2) }),
  gather: (l) => {
    if (l.positional.length < 2) throw new UsageError("usage: gather ID ID... (the cards that say the same)");
    l.useAll();
    return { cards: [...l.positional] };
  },
  ungather: one,
  top: one,
  reverse: ends,
  relink,
  note: (l) => ({ text: l.need(0, "a text"), card: flag(l, "on"), alias: flag(l, "alias") }),
  reply: (l) => ({ note: l.need(0, "a note id"), text: l.need(1, "a text") }),
  resolve: (l) => {
    if (!l.flags.has("all")) return { note: l.need(0, "a note id") };
    if (l.at(0) !== undefined) throw new UsageError("resolve takes a note id or --all, not both");
    return { all: true };
  },
  unresolve: (l) => ({ note: l.need(0, "a note id") }),
  "move-col": moveCol,
  "insert-col": (l) => ({ col: column(l, "insert-col") }),
  "rm-col": (l) => ({ col: column(l, "rm-col") }),
  place: (l) => ({ card: l.need(0, "an id"), x: Number(l.need(1, "x")), y: Number(l.need(2, "y")) }),
  placing: (l) => {
    if (l.at(0) !== "hand" && l.at(0) !== "auto") throw new UsageError("usage: placing hand|auto");
    return { placing: l.at(0) };
  },
};

/** A column's number, whole, as `insert-col` and `rm-col` take it. */
function column(l: Line, verb: string): number {
  const at = l.need(0, "a column number");
  if (!/^\d+$/.test(at)) throw new UsageError(`${verb} takes a whole number, got "${at}"`);
  return Number(at);
}

/** A card verb of the line: the board first, so a line with none is refused for that; its words, then the table's build. */
const said =
  (verb: Verb) =>
  (l: Line): WireCommand => {
    const board = l.target();
    return VERBS[verb](NAMING[verb](l), board) as WireCommand;
  };

/** The card verbs, by the word the line starts with. */
export const CARD_VERBS: Readonly<Record<string, (line: Line) => WireCommand>> = Object.fromEntries(
  (Object.keys(NAMING) as Verb[]).map((verb) => [verb, said(verb)]),
);
