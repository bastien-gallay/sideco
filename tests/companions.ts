/**
 * Preloaded by `bun test`: a companion a test starts must be gone when the run ends (T389).
 * One that outlives its test keeps a port and a journal busy, and has made a later CI run
 * time out before its first test. The run fails naming the project it served, and the
 * companion is stopped.
 *
 * Only the companions this checkout's code runs count: another worktree may be running
 * its own suite at the same time.
 */
import { afterAll } from "bun:test";
import { join } from "node:path";

const MAIN = join(import.meta.dir, "..", "src", "cli", "main.ts");
const GRACE_MS = 2000;
const PS_DEADLINE_MS = 2000;

let blind = false;

/** The processes as `ps` lists them; none where it may not run, as in a sandbox: the guard is off there. */
function processes(): string {
  try {
    // Synchronous, it holds the run and its timers while it lasts: a deadline of its own (T396).
    const listed = Bun.spawnSync(["ps", "axww", "-o", "pid=,command="], {
      stderr: "ignore",
      timeout: PS_DEADLINE_MS,
    });
    if (listed.exitedDueToTimeout) throw new Error(`no answer within ${PS_DEADLINE_MS / 1000} s`);
    return listed.stdout.toString();
  } catch (error) {
    if (!blind)
      console.warn(`tests/companions.ts: ps could not run (${error}); companions left by tests go unseen`);
    blind = true;
    return "";
  }
}

/** The companions of this checkout that run now, by process id, with the project each serves. */
export function companions(): Map<number, string> {
  const running = new Map<number, string>();
  for (const line of processes().split("\n")) {
    const match = /^\s*(\d+)\s+\S+\s+(\S+)\s+serve\b(.*)$/.exec(line);
    if (!match || match[2] !== MAIN) continue;
    running.set(Number(match[1]), /--root\s+(\S+)/.exec(match[3] ?? "")?.[1] ?? "(no root)");
  }
  return running;
}

/** The companions that started after `before` and still run, waiting a little for those that are stopping. */
export async function survivors(
  before: ReadonlySet<number>,
  graceMs = GRACE_MS,
): Promise<Map<number, string>> {
  const started = Date.now();
  for (;;) {
    const left = new Map([...companions()].filter(([pid]) => !before.has(pid)));
    if (left.size === 0 || Date.now() - started >= graceMs) return left;
    await Bun.sleep(100);
  }
}

const before = new Set(companions().keys());

afterAll(async () => {
  const left = await survivors(before);
  if (left.size === 0) return;
  for (const pid of left.keys()) process.kill(pid, "SIGTERM");
  const roots = [...left].map(([pid, root]) => `  ${pid} serving ${root}`).join("\n");
  throw new Error(`${left.size} companion(s) outlived the tests that started them (now stopped):\n${roots}`);
});
