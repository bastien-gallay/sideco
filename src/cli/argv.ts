/**
 * The command language. One grammar serves the shell (`sideco add event "Paid"`)
 * and batch files (`sideco apply`, one command per line), so what the agent learns
 * once works in both.
 */
import { slugify } from "../domain/commands.ts";
import { laneOfSlice } from "../domain/story-lanes.ts";
import { parseArgs, tokenize, UsageError } from "./args.ts";
import { CARD_VERBS, type Line, type WireCommand } from "./card-verbs.ts";

export { type Args, parseArgs, tokenize, UsageError } from "./args.ts";

export type { WireCommand } from "./card-verbs.ts";

export interface Action {
  command: WireCommand;
  /** Set by `board new`: the board the following lines write to. */
  board?: string;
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
  const said = (index: number, what: string): string => {
    const value = at(index);
    if (value === undefined) throw new UsageError(`\`${verb}\` needs ${what}, or "" for the workshop's`);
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
    if (card) return { command: card(line) };
    switch (verb) {
      case "board": {
        if (at(0) === "rm") {
          const id = at(1);
          if (!id)
            throw new UsageError("`board rm` needs the id of the board to remove (see `sideco boards`)");
          return { command: { kind: "remove-board", board: id } };
        }
        if (at(0) !== "new")
          throw new UsageError('usage: board new "Title" [--format F] [--id ID] | board rm ID');
        const title = need(1, "a title");
        const id = flags.get("id") ?? slugify(title);
        return {
          command: {
            kind: "create-board",
            board: id,
            title,
            format: flags.get("format") ?? "event-storming",
          },
          board: id,
        };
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
      case "place":
        return {
          command: {
            kind: "place",
            board: target(),
            cards: [{ id: need(0, "an id"), x: Number(need(1, "x")), y: Number(need(2, "y")) }],
          },
        };
      case "placing":
        if (at(0) !== "hand" && at(0) !== "auto") throw new UsageError("usage: placing hand|auto");
        return { command: { kind: "placing", board: target(), byHand: at(0) === "hand" } };
      case "renumber":
        return { command: { kind: "renumber", board: target(), id: need(0, "an id"), to: at(1) } };
      case "retype": {
        const [id, type] = [need(0, "an id"), need(1, "a type")];
        return { command: { kind: "renumber", board: target(), id, type, to: at(2) } };
      }
      case "insert-col": {
        const at = need(0, "a column number");
        if (!/^\d+$/.test(at)) throw new UsageError(`insert-col takes a whole number, got "${at}"`);
        return { command: { kind: "insert-column", board: target(), at: Number(at) } };
      }
      case "rm-col": {
        const at = need(0, "a column number");
        if (!/^\d+$/.test(at)) throw new UsageError(`rm-col takes a whole number, got "${at}"`);
        return { command: { kind: "remove-column", board: target(), at: Number(at) } };
      }
      case "move-col": {
        const [from, to] = [need(0, "the number of the column to move"), need(1, "the number it takes")];
        for (const raw of [from, to])
          if (!/^\d+$/.test(raw)) throw new UsageError(`move-col takes whole numbers, got "${raw}"`);
        return { command: { kind: "move-column", board: target(), from: Number(from), to: Number(to) } };
      }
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

export const BOARD_VERBS: ReadonlySet<string> = new Set([
  "board",
  "retitle",
  "purpose",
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
      commands.push(action.command);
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
