/**
 * The workspace a session belongs to, pinned where it is first heard of (T546).
 * Claude Code gives each hook the session's current directory: after a `cd` to
 * another repository, a hook looked up from there found no workspace, or
 * another's, and the end of the tool and of the turn were lost. The session
 * stayed "thinking" on its board, then "silent". Pinned, it keeps its own.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { homeDir } from "../server/start.ts";
import { findRoot } from "./client.ts";

/** Claude Code's session ids are UUIDs: anything else names no file. */
const pinOf = (session: string, home: string): string | undefined =>
  /^[\w-]+$/.test(session) ? join(home, "pins", session) : undefined;

function pinned(pin: string): string | undefined {
  if (!existsSync(pin)) return undefined;
  const root = readFileSync(pin, "utf8").trim();
  return root !== "" && existsSync(root) ? root : undefined;
}

/**
 * The root of the session's workspace. A session that starts, or is first heard of, where a workspace is
 * pins it; afterwards its pin wins over where it stands. A start elsewhere in a workspace, by a resume, moves it.
 */
export function sessionRoot(
  session: string,
  cwd: string,
  start: boolean,
  home = homeDir(),
): string | undefined {
  const pin = pinOf(session, home);
  const kept = pin && !start ? pinned(pin) : undefined;
  if (kept) return kept;
  const here = findRoot(cwd);
  if (!pin) return here;
  if (!here) return pinned(pin);
  mkdirSync(join(home, "pins"), { recursive: true });
  writeFileSync(pin, here);
  return here;
}

/** The session ended: its pin goes. */
export function unpin(session: string, home = homeDir()): void {
  const pin = pinOf(session, home);
  if (pin) rmSync(pin, { force: true });
}
