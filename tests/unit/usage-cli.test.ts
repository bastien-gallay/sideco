import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { usageText } from "../../src/cli/usage.ts";

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "sideco-usage-cli-"));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

test("sideco usage on, show, purge, off: the switch, the counts, the notes gone (T576)", () => {
  expect(usageText(["show"], home)).toContain("off");
  expect(usageText(["on"], home)).toContain("on");
  expect(existsSync(join(home, "usage", "on"))).toBe(true);
  writeFileSync(
    join(home, "usage", "2026-12.jsonl"),
    [
      { ts: "2026-12-10T09:00:00Z", surface: "page", name: "move", via: "drag", outcome: "ok" },
      { ts: "2026-12-10T09:01:00Z", surface: "page", name: "move", via: "key", outcome: "ok" },
      { day: "2026-12-10", surface: "hook", name: "tool-start", n: 40 },
      { day: "2026-12-10", surface: "page", name: "page.find", n: 3 },
    ]
      .map((line) => JSON.stringify(line))
      .join("\n"),
  );
  expect(usageText(["show"], home).split("\n").slice(1)).toEqual([
    "     40  hook  tool-start",
    "      3  page  page.find",
    "      2  page  move",
  ]);
  expect(usageText(["purge"], home)).toContain("purged");
  expect(readdirSync(join(home, "usage"))).toEqual(["on"]);
  expect(usageText(["off"], home)).toContain("off");
  expect(existsSync(join(home, "usage", "on"))).toBe(false);
  expect(() => usageText(["bavard"], home)).toThrow("sideco usage on|off|show|purge");
});
