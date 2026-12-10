/**
 * Names for what a batch creates. Ids are given as a batch is applied, so a
 * batch that adds a card cannot know its id when it goes on to link it: it
 * names the card (`alias`) and writes `@name` in the commands after it.
 *
 * A name lives for one batch. `resolveAliases` puts the id back before a
 * command is decided, so events carry ids and the journal never sees a name.
 */

import { type Command, CommandError, referredName } from "./commands.ts";
import type { Pair } from "./model.ts";

/** The names given so far in a batch, each with what it stands for: an id, on the board that gave it. */
export type Aliases = ReadonlyMap<string, { board: string; id: string }>;

/**
 * What an id or a `@name` given on `board` stands for: the id itself, or the one the name was given. `board` null:
 * a card of any board, as the card a board details (T608).
 */
function idOf(aliases: Aliases, board: string | null | undefined): (given: string) => string {
  return (given) => {
    const name = referredName(given);
    if (name === undefined) return given;
    const found = aliases.get(name);
    if (found === undefined) {
      const known = [...aliases.keys()].join(", ") || "none";
      throw new CommandError(`nothing is named @${name} earlier in this batch (names so far: ${known})`);
    }
    // Ids repeat from board to board: the same E1 elsewhere is another card.
    if (board !== null && found.board !== board) {
      throw new CommandError(`@${name} names ${found.id} on "${found.board}", not a card of "${board}"`);
    }
    return found.id;
  };
}

/** The pair a note on a link names, each end with its id (T333). */
const resolvedLink = (link: Pair | undefined, id: (given: string) => string): Pair | undefined =>
  link && { src: id(link.src), dst: id(link.dst) };

/**
 * The command as it is decided: every `@name` replaced by its id. Refuses a
 * name that no earlier command gave, and a new name that is already taken.
 */
export function resolveAliases(command: Command, aliases: Aliases): Command {
  const giving = nameGiven(command);
  const taken = giving === undefined ? undefined : aliases.get(giving);
  if (taken !== undefined) {
    throw new CommandError(`@${giving} already names ${taken.id} in this batch; choose another name`);
  }
  // The card a board details is on another board: it is named on any (T608).
  const across = command.kind === "create-board" || command.kind === "origin";
  return withIds(command, idOf(aliases, across ? null : "board" in command ? command.board : undefined));
}

/** The commands that name one card, and only it, by `id`. */
const ON_ONE: ReadonlySet<Command["kind"]> = new Set([
  "rename",
  "label",
  "unlabel",
  "annotate",
  "mark",
  "remove",
  "renumber",
  "resolve",
  "unresolve",
  "detach",
  "ungather",
  "top",
]);

/** The command with every card it names by `@name` under its id. */
function withIds(command: Command, id: (given: string) => string): Command {
  const optional = (given: string | undefined): string | undefined =>
    given === undefined ? undefined : id(given);
  if (ON_ONE.has(command.kind) && "id" in command && command.id !== undefined)
    return { ...command, id: id(command.id) } as Command;
  switch (command.kind) {
    case "add":
      return {
        ...command,
        from: optional(command.from),
        before: optional(command.before),
        between: resolvedLink(command.between, id),
      };
    case "attach":
      return { ...command, id: id(command.id), parent: id(command.parent) };
    case "move":
      return { ...command, id: id(command.id), before: optional(command.before) };
    case "link":
    case "unlink":
    case "reverse":
      return { ...command, src: id(command.src), dst: id(command.dst) };
    case "relink":
      return { ...command, src: id(command.src), dst: id(command.dst), to: id(command.to) };
    case "focus":
    case "transfer":
    case "copy":
    case "gather":
      return { ...command, ids: command.ids.map(id) };
    case "place":
      return { ...command, cards: command.cards.map((card) => ({ ...card, id: id(card.id) })) };
    case "note":
      return { ...command, target: optional(command.target), link: resolvedLink(command.link, id) };
    case "reply":
      return { ...command, to: id(command.to) };
    // The card a board details, named in the batch that made it (T608).
    case "create-board":
      return { ...command, origin: optional(command.origin), system: optional(command.system) };
    case "origin":
      return command.card === "" ? command : { ...command, card: id(command.card) };
    default:
      return command;
  }
}

/** The names once `command` has created `minted`: one more if the command named it. */
export function bindAlias(aliases: Aliases, command: Command, minted: string | undefined): Aliases {
  const name = nameGiven(command);
  if (name === undefined || minted === undefined || !("board" in command)) return aliases;
  return new Map(aliases).set(name, { board: command.board, id: minted });
}

function nameGiven(command: Command): string | undefined {
  return "alias" in command ? command.alias : undefined;
}
