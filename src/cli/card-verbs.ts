/**
 * The verbs of the cards, their links and their notes, as the command line says
 * them: the ones the MCP tools also have (T391). Each reads its words from the
 * line through the helpers of `boardAction`.
 */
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

const add = (l: Line): WireCommand => ({
  kind: "add",
  board: l.target(),
  type: l.need(0, "a type"),
  label: l.need(1, "a title"),
  id: l.flags.get("id"),
  col: l.number("col"),
  lane: l.flags.get("lane"),
  detail: l.flags.get("detail"),
  before: l.flags.get("before"),
  from: l.flags.get("from"),
  edgeLabel: l.flags.get("edge"),
  alias: l.flags.get("alias"),
});

const labelling = (l: Line): WireCommand => {
  l.need(1, "a label");
  l.useAll();
  return { kind: l.verb, board: l.target(), id: l.need(0, "an id"), labels: l.positional.slice(1) };
};

const copy = (l: Line): WireCommand => {
  const to = l.flags.get("to-board");
  if (l.positional.length === 0 || !to) throw new UsageError("usage: copy ID... --to-board BOARD [--lane L]");
  l.useAll();
  return { kind: "copy", board: l.target(), ids: l.positional, to, lane: l.flags.get("lane") };
};

const move = (l: Line): WireCommand => {
  if (l.flags.has("to-board")) {
    if (l.positional.length === 0) throw new UsageError("usage: move ID... --to-board BOARD [--lane L]");
    l.useAll();
    const to = l.flags.get("to-board") ?? "";
    return { kind: "transfer", board: l.target(), ids: l.positional, to, lane: l.flags.get("lane") };
  }
  if (l.positional.length < 2 && !["lane", "col", "before"].some((name) => l.flags.has(name)))
    throw new UsageError("`move` needs where to: --lane L, --col N or --before ID");
  return {
    kind: "move",
    board: l.target(),
    id: l.need(0, "an id"),
    col: l.number("col"),
    lane: l.flags.get("lane"),
    before: l.flags.get("before"),
  };
};

const ends = (l: Line) => ({
  board: l.target(),
  src: l.need(0, "a source id"),
  dst: l.need(1, "a target id"),
});

const relink = (l: Line): WireCommand => {
  const from = l.flags.get("from");
  const to = from ?? l.flags.get("to");
  if (to === undefined || (from !== undefined && l.flags.has("to")))
    throw new UsageError("usage: relink SRC DST --from ID | --to ID");
  return { kind: "relink", ...ends(l), end: from === undefined ? "dst" : "src", to };
};

const mark = (l: Line): WireCommand => ({
  kind: "mark",
  board: l.target(),
  id: l.need(0, "an id"),
  done: l.verb === "done",
});

/** The card verbs, by the word the line starts with. */
export const CARD_VERBS: Readonly<Record<string, (line: Line) => WireCommand>> = {
  add,
  rename: (l) => ({ kind: "rename", board: l.target(), id: l.need(0, "an id"), label: l.need(1, "a title") }),
  detail: (l) => ({ kind: "annotate", board: l.target(), id: l.need(0, "an id"), detail: l.at(1) ?? "" }),
  label: labelling,
  unlabel: labelling,
  done: mark,
  undone: mark,
  copy,
  move,
  rm: (l) => ({ kind: "remove", board: l.target(), id: l.need(0, "an id") }),
  link: (l) => ({ kind: "link", ...ends(l), label: l.at(2) }),
  unlink: (l) => ({ kind: "unlink", ...ends(l) }),
  reverse: (l) => ({ kind: "reverse", ...ends(l) }),
  relink,
  note: (l) => ({
    kind: "note",
    board: l.target(),
    text: l.need(0, "a text"),
    target: l.flags.get("on"),
    alias: l.flags.get("alias"),
  }),
  reply: (l) => ({ kind: "reply", board: l.target(), to: l.need(0, "a note id"), text: l.need(1, "a text") }),
  resolve: (l) => ({ kind: "resolve", board: l.target(), id: l.need(0, "a note id") }),
};
