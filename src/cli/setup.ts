/**
 * `sideco setup AGENT`: declare Sideco to another agent than Claude Code, in the project at
 * or above the folder it runs in (agy T351, Cursor T564).
 */
import { isBinary, ownBin } from "../self.ts";
import { UsageError } from "./args.ts";
import { findRoot } from "./client.ts";
import { setupAgy } from "./setup-agy.ts";
import { setupCursor } from "./setup-cursor.ts";

export { agyHint } from "./setup-agy.ts";

const USAGE = "usage: sideco setup agy|cursor";

/** `sideco setup agy|cursor`; prints what it did, one line each. */
export function setup(rest: string[], cwd: string): number {
  const agent = rest[0];
  if (agent !== "agy" && agent !== "cursor") throw new UsageError(USAGE);
  // agy takes the plugin's skill, which a binary does not carry (T447); Cursor takes no skill.
  if (agent === "agy" && isBinary())
    throw new UsageError("setup agy links the plugin's skill: run it from the plugin, which runs on Bun");
  const root = findRoot(cwd) ?? cwd;
  const said = agent === "agy" ? setupAgy(root, ownBin()) : setupCursor(root, ownBin());
  for (const line of said.lines) console.log(line);
  return said.code;
}
