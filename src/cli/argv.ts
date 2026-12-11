/**
 * The command language. One grammar serves the shell (`sideco add event "Paid"`)
 * and batch files (`sideco apply`, one command per line), so what the agent learns
 * once works in both.
 */
import { boardMade } from "../domain/board-from.ts";
import { laneOfSlice } from "../domain/story-lanes.ts";
import { viewOf } from "../domain/viewing.ts";
import { parseArgs, tokenize, UsageError } from "./args.ts";
import { CARD_VERBS, type Line, movesOf, type WireCommand } from "./card-verbs.ts";

export { type Args, parseArgs, tokenize, UsageError } from "./args.ts";

export type { WireCommand } from "./card-verbs.ts";

export interface Action {
  command: WireCommand;
  /** The commands of the same line sent with it, as one gesture: `move ID... --lane L` (T638). */
  also?: WireCommand[];
  /** Set by `board new`: the board the following lines write to. */
  board?: string;
}

/** What a line sends: its command, and those sent with it as one gesture (T638). */
export const sentBy = (action: Action): WireCommand[] => [action.command, ...(action.also ?? [])];

/** `folder "Name" --board A,B,C`: several boards in one folder, one undo, as the home page files those chosen (S533). */
function filing(boards: string, folder: string): Action {
  const ids = boards.split(",").map((board) => board.trim());
  if (ids.some((id) => id === "")) throw new UsageError(`--board ${boards}: a board id between each comma`);
  const [board, ...more] = ids;
  return more.length === 0 || board === undefined
    ? { command: { kind: "folder", board: board ?? boards, folder } }
    : { command: { kind: "file-boards", boards: ids, folder } };
}

/** The verbs that write to a board. `board` is the default board, when one is known. */
export function boardAction(tokens: readonly string[], board: string | undefined): Action {
  const [verb = "", ...rest] = tokens;
  const { positional: p, flags } = parseArgs(rest);
  const target = (): string => {
    const chosen = flags.get("board") ?? board;
    if (!chosen) throw new UsageError("which board? pass --board ID (see `sideco boards`)");
    return chosen;
  };
  /** How many positional arguments the verb read: one more is an argument in excess. */
  let used = 0;
  const at = (index: number): string | undefined => {
    used = Math.max(used, index + 1);
    return p[index];
  };
  const need = (index: number, what: string): string => {
    const value = at(index);
    if (value === undefined || value === "") throw new UsageError(`\`${verb}\` needs ${what}`);
    return value;
  };
  /** Like `need`, but "" is a value: it gives back what the workshop says. */
  const said = (index: number, what: string, empty = "for the workshop's"): string => {
    const value = at(index);
    if (value === undefined) throw new UsageError(`\`${verb}\` needs ${what}, or "" ${empty}`);
    return value;
  };
  const number = (name: string): number | undefined => {
    const raw = flags.get(name);
    if (raw === undefined) return undefined;
    if (!/^\d+$/.test(raw)) throw new UsageError(`--${name} takes a whole number, got "${raw}"`);
    return Number(raw);
  };

  const card = CARD_VERBS[verb];
  const line: Line = {
    verb,
    positional: p,
    flags,
    target,
    at,
    need,
    number,
    useAll: () => {
      used = p.length;
    },
  };
  const action = ((): Action => {
    const many = verb === "move" ? movesOf(line) : undefined;
    if (many) return { command: many[0] as WireCommand, also: many.slice(1) };
    if (card) return { command: card(line) };
    switch (verb) {
      case "board": {
        if (at(0) === "rm") {
          // `board rm A B C`: several at once, one undo bringing them back (S533).
          const ids = p.slice(1);
          used = p.length;
          const [id, ...more] = ids;
          if (!id)
            throw new UsageError("`board rm` needs the id of the board to remove (see `sideco boards`)");
          return more.length === 0
            ? { command: { kind: "remove-board", board: id } }
            : { command: { kind: "remove-boards", boards: ids } };
        }
        if (at(0) !== "new")
          throw new UsageError(
            'usage: board new "Title" [--format F] [--id ID] [--on ID] [--folder F] [--from CONTEXT [--system ID]] | board rm ID',
          );
        const title = need(1, "a title");
        if (flags.has("from")) {
          const grown = grownFromLine(title, flags);
          return { command: grown, board: String(grown.board) };
        }
        if (flags.has("system"))
          throw new UsageError("--system says the system a board --from details: give --from");
        const [id, format, origin, folder] = ["id", "format", "on", "folder"].map((name) => flags.get(name));
        const command = boardMade(title, { id, format, origin, folder });
        return { command, board: "board" in command ? command.board : undefined };
      }
      case "colour": {
        // `@` alone is the short way to say the key of every `@name`.
        const key = need(0, "a key of label") === "@" ? "assignee" : at(0);
        const colour = need(1, "a colour, or auto");
        return { command: { kind: "colour-label", key, ...(colour === "auto" ? {} : { colour }) } };
      }
      case "session":
        if (at(0) !== "name") throw new UsageError('usage: session name "Name"');
        return { command: { kind: "name-session", name: need(1, "a name") } };
      case "purpose":
        return { command: { kind: "purpose", board: target(), purpose: said(0, "a question") } };
      case "origin": {
        const card = flags.has("clear") ? "" : need(0, "the id of the card it details, or --clear");
        return { command: { kind: "origin", board: target(), card } };
      }
      case "folder":
        // `--rename`: the folder named takes another name, every board of it (T686).
        if (flags.has("rename"))
          return {
            command: {
              kind: "rename-folder",
              folder: need(0, "the folder to rename"),
              to: flags.get("rename") ?? "",
            },
          };
        return filing(target(), said(0, "a folder", "to take it out"));
      case "retitle":
        return { command: { kind: "retitle", board: target(), title: need(0, "a title") } };
      case "lane":
        if (at(0) === "add")
          return {
            command: {
              kind: "add-lane",
              board: target(),
              label: need(1, "a name"),
              before: flags.get("before"),
            },
          };
        if (at(0) === "rm")
          return { command: { kind: "remove-lane", board: target(), lane: need(1, "a column") } };
        if (at(0) === "move")
          return {
            command: {
              kind: "move-lane",
              board: target(),
              lane: need(1, "a column"),
              before: flags.get("before"),
            },
          };
        if (at(0) === "hint")
          return {
            command: {
              kind: "hint-lane",
              board: target(),
              lane: need(1, "a column"),
              hint: said(2, "a hint"),
            },
          };
        return {
          command: {
            kind: "name-lane",
            board: target(),
            lane: need(0, "a column"),
            label: need(1, "a name"),
          },
        };
      case "axis":
        return {
          command: {
            kind: "name-axis",
            board: target(),
            axis: need(0, "an axis, x or y"),
            label: said(1, "a name"),
            low: at(2),
            high: at(3),
          },
        };
      case "slice":
        if (at(0) === "add")
          return {
            command: {
              kind: "add-lane",
              board: target(),
              label: need(1, "a name"),
              before: sliceSaid(flags.get("before")),
            },
          };
        if (at(0) === "rm")
          return { command: { kind: "remove-lane", board: target(), lane: laneOfSlice(need(1, "a lane")) } };
        if (at(0) === "rename")
          return {
            command: {
              kind: "name-lane",
              board: target(),
              lane: laneOfSlice(need(1, "a lane")),
              label: need(2, "a name"),
            },
          };
        throw new UsageError(
          'usage: slice add "Name" [--before LANE] | slice rm LANE | slice rename LANE "Name" (until 0.4: use lane add, lane rm, lane LANE "Name")',
        );
      case "undo":
      case "redo":
        return { command: { kind: verb, board: target() } };
      case "view": {
        const view = viewOf(at(0));
        if (!view) throw new UsageError("usage: view folded|plain");
        return { command: { kind: "view", board: target(), ...view } };
      }
      case "renumber":
        return { command: { kind: "renumber", board: target(), id: need(0, "an id"), to: at(1) } };
      case "focus":
        // Every argument is a card to focus on.
        used = p.length;
        return { command: { kind: "focus", board: target(), ids: p, reason: flags.get("why") } };
      case "pass":
        return {
          command: {
            kind: "pass",
            board: target(),
            to: flags.get("to") ?? "human",
            message: at(0),
            target: flags.get("for"),
          },
        };
      default:
        throw new UsageError(`unknown command "${verb}" (try \`sideco help\`)`);
    }
  })();
  const extra = p[used];
  if (extra !== undefined) {
    const said = `\`${verb}\` takes ${used} argument${used === 1 ? "" : "s"}, not "${extra}"`;
    throw new UsageError(verb === "move" ? `${said}: to choose the column, --lane ${extra}` : said);
  }
  return action;
}

/** `board new "Title" --from CONTEXT [--system ID]` in a batch (T607): the container diagram, grown where the batch is. */
function grownFromLine(title: string, flags: ReadonlyMap<string, string>): WireCommand {
  const format = flags.get("format");
  if (flags.has("on")) throw new UsageError("--from gives the board its card, the system: not with --on");
  if (flags.has("folder"))
    throw new UsageError("--from files the board with its context: not with --folder (sideco folder after)");
  if (format !== undefined && format !== "c4-container")
    throw new UsageError(`--from makes a c4-container board, not a ${format} one`);
  const made = boardMade(title, { id: flags.get("id"), format: "c4-container" });
  return {
    ...made,
    from: flags.get("from"),
    ...(flags.has("system") ? { system: flags.get("system") } : {}),
  };
}

export const BOARD_VERBS: ReadonlySet<string> = new Set([
  "board",
  "retitle",
  "purpose",
  "folder",
  "origin",
  "session",
  "lane",
  "axis",
  "slice",
  "add",
  "rename",
  "detail",
  "done",
  "undone",
  "label",
  "unlabel",
  "colour",
  "undo",
  "redo",
  "move",
  "copy",
  "place",
  "placing",
  "view",
  "rm",
  "renumber",
  "retype",
  "insert-col",
  "rm-col",
  "move-col",
  "link",
  "unlink",
  "reverse",
  "relink",
  "focus",
  "note",
  "reply",
  "resolve",
  "unresolve",
  "attach",
  "detach",
  "gather",
  "ungather",
  "top",
  "pass",
]);

/** A batch file to its commands. Errors name the line. */
export function parseBatch(text: string, board: string | undefined): WireCommand[] {
  const commands: WireCommand[] = [];
  let current = board;
  text.split("\n").forEach((line, index) => {
    try {
      const tokens = tokenize(line);
      if (tokens.length === 0) return;
      // A batch is sent as it is: a dry run in it would be dropped, and the gesture made for real.
      if (tokens.includes("--dry-run"))
        throw new UsageError(`--dry-run does not go in a batch: run \`sideco ${tokens[0]} --dry-run\` alone`);
      const action = boardAction(tokens, current);
      current = action.board ?? current;
      if (action.command.kind === "remove-board" && action.command.board === current) current = undefined;
      commands.push(...sentBy(action));
    } catch (error) {
      if (error instanceof UsageError) throw new UsageError(`line ${index + 1}: ${error.message}`);
      throw error;
    }
  });
  return commands;
}

/** A lane named as a slice, by the slice commands of 0.2.0: `slice-0` is To sort (T404). */
const sliceSaid = (slice: string | undefined): string | undefined =>
  slice === undefined ? undefined : laneOfSlice(slice);
