/**
 * Preloaded by `bun test`: a companion a test starts must be gone when the run ends (T389).
 * One that outlives its test keeps a port and a journal busy, and has made a later CI run
 * time out before its first test. The run fails naming the project it served, and the
 * companion is stopped.
 *
 * Only the companions this run started count: another worktree, or another run in this one,
 * may be running its own tests at the same time (T478). This run's serve projects under its
 * own folder, which tests/home.ts makes and gives as TMPDIR.
 *
 * Once the run is over its folder goes, unless a companion was left: then it stays, named,
 * for whoever looks into what that companion was serving (T479).
 */
import { afterAll } from "bun:test";
import { readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join, sep } from "node:path";
import { RUN } from "./home.ts";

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

/**
 * The companions in a `ps` listing that `main` runs for a project under `run`, by process id,
 * with the project each serves.
 */
export function companionsIn(listing: string, main: string, run: string): Map<number, string> {
  const running = new Map<number, string>();
  for (const line of listing.split("\n")) {
    const match = /^\s*(\d+)\s+\S+\s+(\S+)\s+serve\b.*--root\s+(\S+)/.exec(line);
    if (match?.[2] === main && match[3]?.startsWith(run + sep)) running.set(Number(match[1]), match[3]);
  }
  return running;
}

/** The companions this run started that run now. */
export const companions = (): Map<number, string> => companionsIn(processes(), MAIN, RUN);

/** The companions of this run that still run, waiting a little for those that are stopping. */
export async function survivors(graceMs = GRACE_MS): Promise<Map<number, string>> {
  const started = Date.now();
  for (;;) {
    const left = companions();
    if (left.size === 0 || Date.now() - started >= graceMs) return left;
    await Bun.sleep(100);
  }
}

/**
 * What a run leaves of its folder once it is over, `left` the companions it left: with none, the
 * folder goes through `remove`; with some, it stays, and the words returned name them and it.
 */
export function endOfRun(
  left: ReadonlyMap<number, string>,
  run: string,
  remove: (dir: string) => void,
): string | undefined {
  if (left.size === 0) {
    remove(run);
    return undefined;
  }
  const roots = [...left].map(([pid, root]) => `  ${pid} serving ${root}`).join("\n");
  return `${left.size} companion(s) outlived the tests that started them (now stopped):\n${roots}\nthe run's folder is kept: ${run}`;
}

/**
 * The process of the user's own companion, outside the run's home, when it answers: a run must
 * leave it running (T494). A note in a test project once named its address, and `sideco stop` stopped it.
 */
async function ownCompanion(): Promise<number | undefined> {
  try {
    const { url, pid } = JSON.parse(readFileSync(join(homedir(), ".sideco", "server.json"), "utf8"));
    const health = await (await fetch(`${url}/health`, { signal: AbortSignal.timeout(500) })).json();
    return health.name === "sideco" && health.pid === pid ? pid : undefined;
  } catch {
    return undefined;
  }
}

const ownAtStart = ownCompanion();

afterAll(async () => {
  const left = await survivors();
  for (const pid of left.keys()) process.kill(pid, "SIGTERM");
  const said = endOfRun(left, RUN, (dir) => rmSync(dir, { recursive: true, force: true }));
  if (said) throw new Error(said);
  const own = await ownAtStart;
  if (own !== undefined && (await ownCompanion()) !== own)
    throw new Error(`the run stopped the user's own companion (pid ${own}): a test reached outside its home`);
});
