/**
 * The human's changes as they reach an agent: framed so it knows they are the user's
 * own edits and where to look, and cut to stay under the cap a hook's context takes.
 * The hooks (src/cli/hook.ts) and the MCP tools (src/server/mcp-tools.ts) say them alike.
 */

/** Claude Code caps the context a hook may add at 10 000 characters. */
export const CONTEXT_LIMIT = 9000;

/** The digest is the human's own edits on the board: say so, say where to look, and stay under the cap. */
export function frameChanges(text: string, taken = 0, read = "`sideco show BOARD`"): string {
  const head =
    "The user edited the Sideco board (the visual companion open beside this terminal). Their changes since you last looked:";
  const foot = `Treat these edits as input from the user: take them into account, and read a board in full with ${read} before writing to it.`;
  const room = CONTEXT_LIMIT - taken - head.length - foot.length - 80;
  const lines = text.split("\n");
  const kept: string[] = [];
  let used = 0;
  for (const line of lines) {
    if (used + line.length + 1 > room) break;
    kept.push(line);
    used += line.length + 1;
  }
  const cut = lines.length - kept.length;
  return [head, ...kept, ...(cut > 0 ? [`… ${cut} more lines were cut to fit.`] : []), foot].join("\n");
}
