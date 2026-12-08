/**
 * What the hooks did, for a missed wake to be told afterwards (T568): Claude Code keeps no hook's
 * stderr. One line per fact, `hooks.log` under the home of Sideco: the time, the event, and what came
 * of it or the error. Never what a message says. Only its end is kept: past MAX_BYTES, the older
 * half goes.
 */
import { appendFileSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { homeDir } from "../server/start.ts";

export const MAX_BYTES = 256 * 1024;

/** Where the hooks of a home write their lines: the home of the hook's env over this process's, as its greeting reads it. */
export const hookLogPath = (env: Record<string, string | undefined>): string =>
  join(homeDir({ ...process.env, ...env }), "hooks.log");

/** Writes one line; a log that cannot be written is left be, as the hook must never fail for it. */
export function logHook(
  env: Record<string, string | undefined>,
  fact: { event: string; session?: string; said: string },
  at: Date = new Date(),
): void {
  const path = hookLogPath(env);
  const who = fact.session ? ` ${fact.session.slice(0, 8)}` : "";
  const line = `${at.toISOString()} ${fact.event}${who} ${oneLine(fact.said)}\n`;
  try {
    appendFileSync(path, line);
    if (statSync(path).size > MAX_BYTES) keepEnd(path);
  } catch {
    // No home yet, or no room: the hook goes on without its line.
  }
}

/** The newer half of the log, from a whole line. */
function keepEnd(path: string): void {
  const text = readFileSync(path, "utf8");
  const from = text.indexOf("\n", text.length - MAX_BYTES / 2);
  writeFileSync(path, from === -1 ? "" : text.slice(from + 1));
}

/** An error as one short line: its first line, cut. */
function oneLine(text: string): string {
  const first = text.split("\n", 1)[0] ?? "";
  return first.length > 200 ? `${first.slice(0, 199)}…` : first;
}
