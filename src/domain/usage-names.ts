/**
 * The names a line of the usage journal may carry (T576, S491): every kind of
 * command, and the gestures of the page that write nothing. Nothing else: a
 * name is never a text of the user's, and the gestures never used are the
 * inventory less the names seen.
 */
import type { Command } from "./commands.ts";

/** Every kind of command, held to the type: one added to `Command` and not here fails to compile. */
export const COMMAND_KINDS = [
  "add",
  "add-lane",
  "annotate",
  "attach",
  "colour-label",
  "copy",
  "create-board",
  "delivered",
  "detach",
  "focus",
  "folder",
  "follow",
  "gather",
  "hint-lane",
  "insert-column",
  "label",
  "link",
  "mark",
  "move",
  "move-column",
  "move-lane",
  "name-axis",
  "name-lane",
  "name-session",
  "note",
  "notify",
  "origin",
  "pass",
  "place",
  "placing",
  "prompt",
  "purpose",
  "redo",
  "relink",
  "remove",
  "remove-board",
  "remove-column",
  "remove-lane",
  "rename",
  "renumber",
  "reply",
  "resolve",
  "retitle",
  "reverse",
  "session-end",
  "session-start",
  "task-completed",
  "task-created",
  "todos",
  "tool-finish",
  "tool-start",
  "top",
  "transfer",
  "turn-end",
  "undo",
  "unfollow",
  "ungather",
  "unlabel",
  "unlink",
  "unresolve",
  "view",
] as const satisfies readonly Command["kind"][];

type Missing = Exclude<Command["kind"], (typeof COMMAND_KINDS)[number]>;
/** Fails to compile while a kind of command is missing above. */
export const EVERY_KIND: [Missing] extends [never] ? true : Missing = true;

/** The commands a hook sends: counted by day, not one line each (D55). */
export const HOOK_KINDS: ReadonlySet<string> = new Set([
  "session-start",
  "session-end",
  "name-session",
  "prompt",
  "tool-start",
  "tool-finish",
  "todos",
  "task-created",
  "task-completed",
  "notify",
  "turn-end",
  "delivered",
]);

/** The keys of the whole page that write nothing, by the name of what they ask for (`PageKeys`). */
export const PAGE_GESTURES = [
  "page.find",
  "page.keys",
  "page.focus",
  "page.fold",
  "page.zen",
  "page.tab",
  "page.undo",
  "page.redo",
  "page.send",
] as const;

/** How the human asked for a command: the last key, click or drop before it. */
export const VIAS = ["key", "drag", "click", "dblclick", "menu", "paste", "sheet"] as const;
export type Via = (typeof VIAS)[number];
