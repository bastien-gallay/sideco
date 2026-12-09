/**
 * The links of a note, a reply or a detail that the page could not open (T594):
 * a file the repository does not hold, a card or a note on no board. The text is
 * written all the same; its writer is warned, on the command line and through MCP.
 */
import { citedBoard } from "../domain/choose-board.ts";
import type { Command } from "../domain/commands.ts";
import { citations } from "../domain/markdown.ts";
import type { Workspace } from "../domain/workspace.ts";
import { repoFile, tracked } from "./repo-file.ts";

/** What a batch is warned of, read on the workspace it leads to. */
export type LinkCheck = (commands: readonly Command[], ws: Workspace) => string[];

/** The text a command writes that the page reads as markdown. */
function written(command: Command): string | undefined {
  if (command.kind === "note" || command.kind === "reply") return command.text;
  if (command.kind === "annotate" || command.kind === "add") return command.detail;
  return undefined;
}

/** The check of the project at `root`: its files as git tracks them, its cards as the batch leaves them. */
export function deadLinks(root: string): LinkCheck {
  return (commands, ws) => {
    const cited = commands.flatMap((command) => written(command) ?? []).map(citations);
    const files = new Set(cited.flatMap((c) => c.files));
    const cards = new Set(cited.flatMap((c) => c.cards));
    const listed = files.size > 0 ? tracked(root) : [];
    const missing = [...files].flatMap((file) => {
      const found = repoFile(root, file, listed);
      return "error" in found ? [found.error] : [];
    });
    const nowhere = [...cards].filter((id) => !citedBoard(ws, id)).map((id) => `#${id} is on no board`);
    return [...missing, ...nowhere];
  };
}
