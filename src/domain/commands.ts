/**
 * The closed set of things a human, an agent or a hook may ask for.
 *
 * Reading the journal is tolerant; accepting a command is not. `parseCommand` is
 * the boundary: whatever crosses it is fully typed, and an unknown `kind` or a
 * malformed field is refused with a message that says which one.
 *
 * Where a command takes the id of an element or of a note, it may carry `@name`
 * instead: what an earlier command of the same batch named with `alias`. The
 * hub puts the id back (see `aliases.ts`) before anything is decided.
 */
import {
  alias,
  boardId,
  boardIds,
  CommandError,
  column,
  elementId,
  type Fields,
  flag,
  idOrName,
  LIMITS,
  laneId,
  list,
  oneOf,
  optional,
  referredName,
  scene,
  spot,
  text,
} from "./command-fields.ts";
import { slugify } from "./ids.ts";
import type { Pair } from "./model.ts";

import { LABEL_COLOUR_NAMES, type LabelColourName } from "./render/labels.ts";
import { parseSessionCommand, type SessionCommand } from "./session-commands.ts";
import { laneOfSlice } from "./story-lanes.ts";

export { CommandError, LIMITS, referredName, slugify };

export type Command =
  /**
   * `origin`: the card the board details, by its id (S13). `from`, a context: in a batch, the container diagram
   * of it, all of it copied, `system` the system detailed (T607).
   */
  | {
      kind: "create-board";
      board: string;
      title: string;
      format: string;
      origin?: string;
      from?: string;
      system?: string;
      /** The folder it is made in (T687); none given, it takes its source's, the board of `origin` or `from`. */
      folder?: string;
    }
  /** The card the board details from now on (S13); an empty one lets its card go. */
  | { kind: "origin"; board: string; card: string }
  | { kind: "retitle"; board: string; title: string }
  /** An empty purpose gives the workshop's question back. */
  | { kind: "purpose"; board: string; purpose: string }
  /** An empty folder takes the board out of its own (T520). */
  | { kind: "folder"; board: string; folder: string }
  | { kind: "name-lane"; board: string; lane: string; label: string }
  /** An empty hint gives the workshop's back. */
  | { kind: "hint-lane"; board: string; lane: string; hint: string }
  /** An end left out stays as it is; an empty label gives the workshop's axis back. */
  | { kind: "name-axis"; board: string; axis: string; label: string; low?: string; high?: string }
  /** A lane of the board's own; `lane` keeps an id given before, when a model is read back. */
  | { kind: "add-lane"; board: string; label: string; before?: string; lane?: string }
  | { kind: "remove-lane"; board: string; lane: string }
  /** Before `before`, else last. */
  | { kind: "move-lane"; board: string; lane: string; before?: string }
  | { kind: "remove-board"; board: string }
  | {
      kind: "add";
      board: string;
      type: string;
      label: string;
      id?: string;
      col?: number;
      lane?: string;
      detail?: string;
      /** Place the new element just before this one of its cell or lane. */
      before?: string;
      /** Also link from this element to the new one. */
      from?: string;
      /** Put the new element on this link, cut through it (T683): on a diagram, not with `from`. */
      between?: Pair;
      edgeLabel?: string;
      /** A name for the new element, for the commands after this one in the batch. */
      alias?: string;
    }
  | { kind: "rename"; board: string; id: string; label: string }
  | { kind: "annotate"; board: string; id: string; detail: string }
  | { kind: "label"; board: string; id: string; labels: string[] }
  | { kind: "unlabel"; board: string; id: string; labels: string[] }
  /** Says that what the card stands for is done, or no longer is. */
  | { kind: "mark"; board: string; id: string; done: boolean }
  | { kind: "move"; board: string; id: string; col?: number; lane?: string; before?: string }
  | { kind: "remove"; board: string; id: string }
  /** The cards go to board `to` under their ids, whole, with the links between them (T331). */
  /** `file`: board `to`, in no folder yet, goes in this board's, in the same gesture (T520): what an archive does. */
  | { kind: "transfer"; board: string; ids: string[]; to: string; lane?: string; file?: true }
  /** The cards copied to board `to` under new ids, with the links between them; they stay here (T398). */
  | { kind: "copy"; board: string; ids: string[]; to: string; lane?: string }
  /**
   * Puts cards of a diagram where they are said to go, and the whole diagram by hand (S344).
   * `span`: the width the board has on the page, so that the other cards keep the places it shows.
   */
  | { kind: "place"; board: string; cards: Spot[]; span?: number }
  /** A diagram placed by hand (Snap), or by its links again; `span` as for `place`. */
  | { kind: "placing"; board: string; byHand: boolean; span?: number }
  /** A kanban viewed folded, its tasks under their story, or plain again (T457). */
  | { kind: "view"; board: string; view?: "folded" }
  /** The element takes the id `to`, else the next of its letter in the project. */
  /** With `type`, the card takes that kind too, and the letter that goes with it. */
  | { kind: "renumber"; board: string; id: string; to?: string; type?: string }
  | { kind: "insert-column"; board: string; at: number }
  /** Removes an empty column of a timeline; refused while it holds cards. */
  | { kind: "remove-column"; board: string; at: number }
  /** Moves a whole column of a timeline, or a run of `count` from `from` (T416): the first takes the number `to`. */
  | { kind: "move-column"; board: string; from: number; to: number; count?: number }
  /** `undirected`: true lays a plain relation, false gives a link its arrow; absent, a link keeps its kind (T332). */
  | {
      kind: "link";
      board: string;
      src: string;
      dst: string;
      label?: string;
      undirected?: boolean;
      /** On a sequence, the name of the message the link adds (T584). */
      alias?: string;
    }
  | { kind: "unlink"; board: string; src: string; dst: string }
  /** The card becomes a part of `parent`, a task of its story (T455): distinct from a link. */
  | { kind: "attach"; board: string; id: string; parent: string }
  /** The card is no longer a part of the one it was attached to. */
  | { kind: "detach"; board: string; id: string }
  /** The cards say the same: one group, with no direction (T456). */
  | { kind: "gather"; board: string; ids: string[] }
  /** The card leaves its group. */
  | { kind: "ungather"; board: string; id: string }
  /** The card is put on top of its pile, the one seen (T460). */
  | { kind: "top"; board: string; id: string }
  /** Turns the link round: its source becomes its target, its name kept (S349). */
  | { kind: "reverse"; board: string; src: string; dst: string }
  /** One end of the link src → dst goes to another card: its start (`end: "src"`) or its arrow. */
  | { kind: "relink"; board: string; src: string; dst: string; end: "src" | "dst"; to: string }
  | { kind: "focus"; board: string; ids: string[]; reason?: string }
  /** `link`: the note speaks of the link between two cards, by its pair, and has no card for target (T333). */
  | {
      kind: "note";
      board: string;
      text: string;
      target?: string;
      link?: Pair;
      alias?: string;
    }
  /** Answers a note, in its thread. */
  | { kind: "reply"; board: string; to: string; text: string }
  /** Closes the thread the note belongs to. */
  | { kind: "resolve"; board: string; id: string }
  /** Closes every open thread of the board at once, as on an archive (T618). */
  | { kind: "resolve-all"; board: string }
  | { kind: "unresolve"; board: string; id: string }
  | { kind: "pass"; board: string; to: "agent" | "human"; message?: string; target?: string }
  /** Takes back the caller's last gesture on the board; the board may be one they just removed. */
  /** `ifChanged`: what the human chose, asked about a gesture Claude changed since (B8). */
  | { kind: "undo"; board: string; ifChanged?: "overwrite" | "keep" }
  /** Puts back what the caller's last undo took. */
  | { kind: "redo"; board: string }
  /** Every label of this key wears this colour, on every board; without one, the colour chance gave it. */
  | { kind: "colour-label"; key: string; colour?: LabelColourName }
  /** Every board of a folder takes another name, or none (T686): one gesture a board. */
  | { kind: "rename-folder"; folder: string; to: string }
  /** Several boards filed in one folder at once, the home page's boards chosen (S533): one undo takes them back. */
  | { kind: "file-boards"; boards: string[]; folder: string }
  /** Several boards removed at once, the home page's boards chosen (S533): one undo brings them all back. */
  | { kind: "remove-boards"; boards: string[] }
  | SessionCommand;

/** A card and the point of the scene it goes to. */
export interface Spot {
  id: string;
  x: number;
  y: number;
}

export type CommandKind = Command["kind"];

/** Two cards named as a link's ends: `{ src, dst }`. */
function pairOf(f: Fields, key: string): Pair {
  const value = f[key];
  if (typeof value !== "object" || value === null)
    throw new CommandError(`\`${key}\` must be { src, dst }`, key);
  const ends = value as Fields;
  return { src: idOrName(ends, "src"), dst: idOrName(ends, "dst") };
}

/** The card a board is made to detail, when one is given (S13). */
const originGiven = (f: Fields): { origin?: string } =>
  f.origin === undefined ? {} : { origin: idOrName(f, "origin") };

/** The context a board is grown from in a batch, and the system it details, when given (T607). */
const grownGiven = (f: Fields): { from?: string; system?: string } => ({
  ...(f.from === undefined ? {} : { from: boardId({ board: f.from }) }),
  ...(f.system === undefined ? {} : { system: idOrName(f, "system") }),
});

/** A folder's name, as a board carries it: trimmed, "" for none. */
const folderName = (f: Fields, key = "folder"): string => text(f, key, LIMITS.title, true).trim();

/** The folder a board is made in, when one is given: "" is none, its source's not taken (T687). */
const folderGiven = (f: Fields): { folder?: string } => {
  return f.folder === undefined ? {} : { folder: folderName(f) };
};

/** The card a board details from now on, or none: "" lets it go (S13). */
const cardOrNone = (f: Fields): string => (f.card === "" ? "" : idOrName(f, "card"));

export function parseCommand(input: unknown): Command {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new CommandError("a command is a JSON object with a `kind`");
  }
  const f = input as Fields;
  const kind = f.kind;
  switch (kind) {
    case "create-board":
      return {
        kind,
        board: boardId(f),
        title: text(f, "title", LIMITS.title),
        format: text(f, "format", 40),
        ...originGiven(f),
        ...grownGiven(f),
        ...folderGiven(f),
      };
    case "origin":
      return { kind, board: boardId(f), card: cardOrNone(f) };
    case "purpose":
      return { kind, board: boardId(f), purpose: text(f, "purpose", LIMITS.title, true) };
    case "folder":
      return { kind, board: boardId(f), folder: folderName(f) };
    case "retitle":
      return { kind, board: boardId(f), title: text(f, "title", LIMITS.title) };
    case "name-lane":
      return { kind, board: boardId(f), lane: text(f, "lane", 40), label: text(f, "label", LIMITS.title) };
    case "hint-lane":
      return {
        kind,
        board: boardId(f),
        lane: text(f, "lane", 40),
        hint: text(f, "hint", LIMITS.title, true),
      };
    case "name-axis":
      return {
        kind,
        board: boardId(f),
        axis: text(f, "axis", 1),
        label: text(f, "label", LIMITS.title, true),
        // Empty, an end gives back the workshop's word for it.
        low: optional(f, "low", (x, k) => text(x, k, LIMITS.title, true)),
        high: optional(f, "high", (x, k) => text(x, k, LIMITS.title, true)),
      };
    case "add-lane":
      return {
        kind,
        board: boardId(f),
        label: text(f, "label", LIMITS.title),
        before: optional(f, "before", (x, k) => text(x, k, 40)),
        lane: optional(f, "lane", laneId),
      };
    case "remove-lane":
      return { kind, board: boardId(f), lane: text(f, "lane", 40) };
    // Before T404, a story map's lanes were slices: the slice commands still come, as lane commands.
    case "add-slice":
      return {
        kind: "add-lane",
        board: boardId(f),
        label: text(f, "label", LIMITS.title),
        before: optional(f, "before", (x, k) => laneOfSlice(text(x, k, 40))),
        lane: optional(f, "slice", (x, k) => laneOfSlice(text(x, k, 40))),
      };
    case "remove-slice":
      return { kind: "remove-lane", board: boardId(f), lane: laneOfSlice(text(f, "slice", 40)) };
    case "name-slice":
      return {
        kind: "name-lane",
        board: boardId(f),
        lane: laneOfSlice(text(f, "slice", 40)),
        label: text(f, "label", LIMITS.title),
      };
    case "move-lane":
      return {
        kind,
        board: boardId(f),
        lane: text(f, "lane", 40),
        before: optional(f, "before", (x, k) => text(x, k, 40)),
      };
    case "remove-board":
    case "resolve-all":
      return { kind, board: boardId(f) };
    case "add":
      return {
        kind,
        board: boardId(f),
        type: text(f, "type", 40),
        label: text(f, "label", LIMITS.label),
        id: optional(f, "id", elementId),
        col: optional(f, "col", column),
        lane: optional(f, "lane", (x, k) => text(x, k, 40)),
        detail: optional(f, "detail", (x, k) => text(x, k, LIMITS.detail)),
        before: optional(f, "before", idOrName),
        from: optional(f, "from", idOrName),
        between: optional(f, "between", pairOf),
        edgeLabel: optional(f, "edgeLabel", (x, k) => text(x, k, LIMITS.label)),
        alias: optional(f, "alias", alias),
      };
    case "rename":
      return { kind, board: boardId(f), id: idOrName(f, "id"), label: text(f, "label", LIMITS.label) };
    case "label":
    case "unlabel": {
      const labels = list(f, "labels").map((label) => text({ label }, "label", 60));
      if (labels.length === 0) throw new CommandError("`labels` must name at least one label");
      return { kind, board: boardId(f), id: idOrName(f, "id"), labels };
    }
    case "annotate":
      return {
        kind,
        board: boardId(f),
        id: idOrName(f, "id"),
        detail: text(f, "detail", LIMITS.detail, true),
      };
    case "mark":
      return { kind, board: boardId(f), id: idOrName(f, "id"), done: f.done === true };
    case "place":
      return { kind, board: boardId(f), cards: list(f, "cards").map(spot), span: optional(f, "span", scene) };
    case "placing":
      return { kind, board: boardId(f), byHand: flag(f, "byHand"), span: optional(f, "span", scene) };
    case "view":
      return { kind, board: boardId(f), ...(f.view === "folded" ? { view: "folded" as const } : {}) };
    case "move":
      return {
        kind,
        board: boardId(f),
        id: idOrName(f, "id"),
        col: optional(f, "col", column),
        lane: optional(f, "lane", (x, k) => text(x, k, 40)),
        before: optional(f, "before", idOrName),
      };
    case "remove":
      return { kind, board: boardId(f), id: idOrName(f, "id") };
    case "renumber":
      return {
        kind,
        board: boardId(f),
        id: idOrName(f, "id"),
        to: optional(f, "to", elementId),
        type: optional(f, "type", (x, k) => text(x, k, 40)),
      };
    case "insert-column":
    case "remove-column":
      return { kind, board: boardId(f), at: column(f, "at") };
    case "move-column":
      return {
        kind,
        board: boardId(f),
        from: column(f, "from"),
        to: column(f, "to"),
        count: optional(f, "count", column),
      };
    case "link":
      return {
        kind,
        board: boardId(f),
        src: idOrName(f, "src"),
        dst: idOrName(f, "dst"),
        label: optional(f, "label", (x, k) => text(x, k, LIMITS.label)),
        undirected: optional(f, "undirected", flag),
        alias: optional(f, "alias", alias),
      };
    case "unlink":
    case "reverse":
      return { kind, board: boardId(f), src: idOrName(f, "src"), dst: idOrName(f, "dst") };
    case "relink":
      return {
        kind,
        board: boardId(f),
        src: idOrName(f, "src"),
        dst: idOrName(f, "dst"),
        end: oneOf(f, "end", ["src", "dst"] as const),
        to: idOrName(f, "to"),
      };
    case "transfer":
    case "copy":
      return {
        kind,
        board: boardId(f),
        ids: list(f, "ids").map((id, i) => idOrName({ id }, "id", `ids[${i}]`)),
        to: boardId({ board: f.to }),
        lane: optional(f, "lane", (x, k) => text(x, k, 40)),
        ...(kind === "transfer" && f.file === true ? { file: true as const } : {}),
      };
    case "focus":
      return {
        kind,
        board: boardId(f),
        ids: list(f, "ids").map((id, i) => idOrName({ id }, "id", `ids[${i}]`)),
        reason: optional(f, "reason", (x, k) => text(x, k, LIMITS.label)),
      };
    case "note":
      return {
        kind,
        board: boardId(f),
        text: text(f, "text", LIMITS.note),
        target: optional(f, "target", idOrName),
        link: optional(f, "link", pairOf),
        alias: optional(f, "alias", alias),
      };
    case "reply":
      return { kind, board: boardId(f), to: idOrName(f, "to"), text: text(f, "text", LIMITS.note) };
    case "resolve":
    case "unresolve":
    case "detach":
    case "ungather":
    case "top":
      return { kind, board: boardId(f), id: idOrName(f, "id") };
    case "gather":
      return {
        kind,
        board: boardId(f),
        ids: list(f, "ids").map((id, i) => idOrName({ id }, "id", `ids[${i}]`)),
      };
    case "attach":
      return { kind, board: boardId(f), id: idOrName(f, "id"), parent: idOrName(f, "parent") };
    case "pass":
      return {
        kind,
        board: boardId(f),
        to: oneOf(f, "to", ["agent", "human"] as const),
        message: optional(f, "message", (x, k) => text(x, k, LIMITS.note)),
        target: optional(f, "target", (x, k) => text(x, k, 200)),
      };
    case "undo":
      return {
        kind,
        board: boardId(f),
        ifChanged: optional(f, "ifChanged", (x, k) => oneOf(x, k, ["overwrite", "keep"] as const)),
      };
    case "redo":
      return { kind, board: boardId(f) };
    case "rename-folder":
      return {
        kind,
        folder: text(f, "folder", LIMITS.title).trim(),
        to: folderName(f, "to"),
      };
    case "file-boards":
      return { kind, boards: boardIds(f), folder: folderName(f) };
    case "remove-boards":
      return { kind, boards: boardIds(f) };
    case "colour-label":
      return {
        kind,
        key: text(f, "key", LIMITS.label),
        colour: optional(f, "colour", (x, k) => oneOf(x, k, LABEL_COLOUR_NAMES)),
      };
    default: {
      const session = parseSessionCommand(f);
      if (session) return session;
      throw new CommandError(`unknown command kind: ${JSON.stringify(kind)}`);
    }
  }
}
