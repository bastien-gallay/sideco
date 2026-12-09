/**
 * `sideco usage on|off|show|purge` (T576): the usage journal, off unless the
 * human turns it on. It notes which gestures and commands are used, never what
 * they say, under the home of Sideco; nothing leaves this machine.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { homeDir, usageDir, usageSwitch } from "../server/start.ts";
import { UsageError } from "./args.ts";

export function usageText(words: readonly string[], home = homeDir()): string {
  const dir = usageDir(home);
  const on = usageSwitch(home);
  switch (words[0]) {
    case "on":
      mkdirSync(dir, { recursive: true });
      writeFileSync(on, "");
      return `usage journal on, in ${dir}: names of gestures and commands, never a text; nothing leaves this machine`;
    case "off":
      rmSync(on, { force: true });
      return "usage journal off; what it noted stays until sideco usage purge";
    case "purge":
      for (const file of notes(dir)) rmSync(join(dir, file));
      return `usage journal purged in ${dir}`;
    case "show":
      return [`usage journal ${existsSync(on) ? "on" : "off"}, ${dir}`, ...counted(dir)].join("\n");
    default:
      throw new UsageError("sideco usage on|off|show|purge");
  }
}

const notes = (dir: string): string[] =>
  existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".jsonl")) : [];

/** Each name by how often it was used, most first: a gesture is one, a count is its number. */
function counted(dir: string): string[] {
  const times = new Map<string, number>();
  for (const file of notes(dir))
    for (const text of readFileSync(join(dir, file), "utf8").split("\n")) {
      const line = parsed(text);
      if (!line) continue;
      const key = `${line.surface}  ${line.name}`;
      times.set(key, (times.get(key) ?? 0) + (line.n ?? 1));
    }
  return [...times]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key, n]) => `${String(n).padStart(7)}  ${key}`);
}

/** The command itself: says what it did, and succeeds. */
export function usage(words: readonly string[]): number {
  console.log(usageText(words));
  return 0;
}

/** A line as the companion writes it; none for a blank or damaged one, which is skipped. */
function parsed(text: string): { surface: string; name: string; n?: number } | undefined {
  try {
    return text.trim() === "" ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
}
