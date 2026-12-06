/**
 * One companion per home (T494): a companion takes the lock before it listens,
 * and keeps it while it runs. Another that finds it held by a live process
 * stops there, and the command that started it goes to the one holding it.
 */
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { Refused } from "./refused.ts";

/** A companion is running, or starting, for this home already. */
export class Elsewhere extends Refused {
  constructor(readonly pid?: number) {
    super(
      `another companion runs or is starting${pid === undefined ? "" : ` (pid ${pid})`}; the command line goes to it`,
    );
  }
}

/** Whether a process still runs. */
export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true; // ponytail: a pid the system gave again to another program reads as alive; sideco stop clears it
  } catch {
    return false;
  }
}

function holder(path: string): number | undefined {
  try {
    const pid = Number(readFileSync(path, "utf8"));
    return Number.isInteger(pid) && pid > 0 ? pid : undefined;
  } catch {
    return undefined;
  }
}

/** Takes the lock at `path` for this process; throws `Elsewhere` when a live one holds it. */
export function takeLock(path: string): void {
  for (let tries = 0; tries < 2; tries++) {
    try {
      writeFileSync(path, `${process.pid}\n`, { flag: "wx" });
      return;
    } catch (error) {
      if ((error as { code?: string }).code !== "EEXIST") throw error;
    }
    const pid = holder(path);
    if (pid === process.pid) return;
    if (pid !== undefined && alive(pid)) throw new Elsewhere(pid);
    // ponytail: two starts taking a dead companion's lock at once may both get it; rare, and sideco stop clears it
    rmSync(path, { force: true });
  }
  throw new Elsewhere(holder(path));
}

/** Lets the lock go, if this process holds it. */
export function releaseLock(path: string): void {
  if (holder(path) === process.pid) rmSync(path, { force: true });
}
