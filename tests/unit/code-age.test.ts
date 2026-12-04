/**
 * A companion started before the code it runs was changed says so (T394): the
 * newest file of the folder it runs from, whatever folder that is (the clone,
 * the plugin's cache), against the hour it started.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { codeAge, newestIn } from "../../src/server/code-age.ts";

/** A folder of code anywhere, a file in a subfolder, all dated `at`. */
function folder(at: Date): { dir: string; touch: (when: Date) => void } {
  const dir = mkdtempSync(join(tmpdir(), "sideco-code-"));
  mkdirSync(join(dir, "server"));
  for (const file of ["main.ts", "server/http.ts"]) {
    writeFileSync(join(dir, file), "// code\n");
    utimesSync(join(dir, file), at, at);
  }
  return { dir, touch: (when) => utimesSync(join(dir, "server/http.ts"), when, when) };
}

const T0 = new Date("2026-12-04T09:00:00Z");
const later = (minutes: number): Date => new Date(T0.getTime() + minutes * 60_000);

describe("the age of the code a companion runs (T394)", () => {
  test("the newest file of any folder, its subfolders included", () => {
    const { dir, touch } = folder(T0);
    expect(newestIn(dir)).toBe(T0.getTime());
    touch(later(5));
    expect(newestIn(dir)).toBe(later(5).getTime());
  });

  test("a folder changed after the start is stale, and stays so", () => {
    const { dir, touch } = folder(T0);
    const age = codeAge(dir, later(1), 0);
    expect(age.stale()).toBe(false);
    touch(later(2));
    expect(age.stale()).toBe(true);
    touch(T0);
    expect(age.stale()).toBe(true);
    expect(age.started).toEqual(later(1));
  });

  test("between two looks, the last answer is kept", () => {
    const { dir, touch } = folder(T0);
    let now = later(1).getTime();
    const age = codeAge(dir, later(1), 25_000, () => now);
    expect(age.stale()).toBe(false);
    touch(later(2));
    now += 10_000;
    expect(age.stale()).toBe(false);
    now += 20_000;
    expect(age.stale()).toBe(true);
  });

  test("a folder that cannot be read is not stale", () => {
    expect(codeAge(join(tmpdir(), "sideco-no-such-folder"), T0, 0).stale()).toBe(false);
  });
});
