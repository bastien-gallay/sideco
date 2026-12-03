/**
 * A command a test runs, given a deadline (T396): one that outlives it is
 * stopped, and the test fails at once naming it, rather than hang the run.
 * A full run once sat 907 s on one such command, under a heavy load.
 */

export interface Ran {
  code: number;
  out: string;
  err: string;
}

export interface RanOptions {
  cwd?: string;
  env?: Record<string, string | undefined>;
  stdin?: string;
  deadlineMs: number;
}

export async function ran(argv: string[], options: RanOptions): Promise<Ran> {
  const child = Bun.spawn(argv, {
    cwd: options.cwd,
    env: options.env,
    stdin: options.stdin === undefined ? "ignore" : new Blob([options.stdin]),
    stdout: "pipe",
    stderr: "pipe",
    timeout: options.deadlineMs,
    killSignal: "SIGKILL",
  });
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (child.signalCode === "SIGKILL")
    throw new Error(`${argv.join(" ")} gave no answer within ${options.deadlineMs / 1000} s`);
  return { code, out: out.trim(), err: err.trim() };
}
