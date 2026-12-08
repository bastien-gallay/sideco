import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hookLogPath, logHook, MAX_BYTES } from "../../src/cli/hook-log.ts";

let home: string;
let env: Record<string, string>;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "sideco-hook-log-"));
  env = { SIDECO_HOME: home };
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

test("one line per fact under the home: the time, the event, the session's first 8 characters, what came of it (T568)", () => {
  logHook(
    env,
    { event: "Stop rewake", session: "127bd8a2-f895-4cca", said: "waits" },
    new Date("2026-12-08T07:14:05Z"),
  );
  logHook(env, { event: "Stop rewake", session: "127bd8a2-f895-4cca", said: "error: boom\n  at x" });
  const lines = readFileSync(join(home, "hooks.log"), "utf8").trimEnd().split("\n");
  expect(lines[0]).toBe("2026-12-08T07:14:05.000Z Stop rewake 127bd8a2 waits");
  // An error's first line only.
  expect(lines[1]).toEndWith("Stop rewake 127bd8a2 error: boom");
});

test("past its size, only the newer half of the log is kept, from a whole line", () => {
  const path = hookLogPath(env);
  writeFileSync(path, `${"x".repeat(99)}\n`.repeat(Math.ceil(MAX_BYTES / 100)));
  logHook(env, { event: "Stop rewake", said: "timeout" });
  expect(statSync(path).size).toBeLessThanOrEqual(MAX_BYTES / 2 + 200);
  const text = readFileSync(path, "utf8");
  expect(text.startsWith("x".repeat(99))).toBe(true);
  expect(text.trimEnd().endsWith("Stop rewake timeout")).toBe(true);
});

test("a home that is not there leaves the hook be", () => {
  expect(() =>
    logHook({ SIDECO_HOME: join(home, "nowhere", "deeper") }, { event: "Stop", said: "x" }),
  ).not.toThrow();
  expect(existsSync(join(home, "nowhere"))).toBe(false);
});
