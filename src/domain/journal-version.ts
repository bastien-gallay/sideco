/**
 * How the journal reads (T464). An older Sideco's directed link between a story and its task, or between two
 * points of a retro, meant a parent or a group; the journal is not rewritten, so it says once, at the first
 * write on a board of a Sideco that knows better, from which point a link is only a link.
 */
import type { Command } from "./commands.ts";
import type { ProjectEvent } from "./events.ts";
import type { Workspace } from "./model.ts";

/** The version from which a directed link is a link. */
const LINKS_ARE_LINKS = 2;

/** The version this Sideco writes. */
export const JOURNAL_VERSION = LINKS_ARE_LINKS;

/** The mark to write before these commands: on a journal that has none, when one of them writes on a board. */
export function versionMark(
  ws: Pick<Workspace, "version">,
  commands: readonly Command[],
): ProjectEvent | undefined {
  if (ws.version !== undefined || !commands.some((command) => "board" in command)) return undefined;
  return { event: "JournalVersioned", version: JOURNAL_VERSION };
}

/** Whether a link of this journal, at this point, may mean a parent or a group: an older Sideco laid it. */
export const readsOlderLinks = (ws: Pick<Workspace, "version">): boolean =>
  (ws.version ?? 1) < LINKS_ARE_LINKS;

/** The journal says its version: what follows reads as that version writes. */
export function applyVersion(ws: Workspace, e: { version: number }): void {
  ws.version = e.version;
}
