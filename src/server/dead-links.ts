/**
 * The links of a note, a reply or a detail that the page could not open (T594):
 * a file the repository does not hold, a card or a note on no board. The text is
 * written all the same; its writer is warned, on the command line and through MCP.
 */
import { holderOf, noteGoneFrom, noteHolderOf, retiredFrom } from "../domain/choose-board.ts";
import type { Command } from "../domain/commands.ts";
import { isNoteId } from "../domain/links.ts";
import { citations } from "../domain/markdown.ts";
import type { Workspace } from "../domain/workspace.ts";
import { repoFile } from "./repo-file.ts";

/** What a batch is warned of, read on the workspace it leads to. */
export type LinkCheck = (commands: readonly Command[], ws: Workspace) => string[];

/** The text a command writes that the page reads as markdown. */
function written(command: Command): string | undefined {
  if (command.kind === "note" || command.kind === "reply") return command.text;
  if (command.kind === "annotate" || command.kind === "add") return command.detail;
  return undefined;
}

/** Whether the page leads a `#ID` somewhere: to the board that holds it, or to the one it was removed from. */
function leads(ws: Workspace, id: string): boolean {
  const board = isNoteId(id)
    ? (noteHolderOf(ws, id) ?? noteGoneFrom(ws, id))
    : (holderOf(ws, id) ?? retiredFrom(ws, id));
  return board !== undefined;
}

/** The check of the project at `root`: its files as git tracks them, its cards as the batch leaves them. */
export function deadLinks(root: string): LinkCheck {
  return (commands, ws) => {
    const files = new Set<string>();
    const cards = new Set<string>();
    for (const text of commands.map(written)) {
      if (!text) continue;
      const cited = citations(text);
      for (const file of cited.files) files.add(file);
      for (const card of cited.cards) cards.add(card);
    }
    const missing = [...files].flatMap((file) => {
      const found = repoFile(root, file);
      return "error" in found ? [found.error] : [];
    });
    return [...missing, ...[...cards].filter((id) => !leads(ws, id)).map((id) => `#${id} is on no board`)];
  };
}
