/**
 * sideco.dev names the version in one place, package.json (T504, S465): the page
 * holds a marker the site's build replaces, so a release never leaves the page behind.
 */
import { expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { VERSION } from "../../src/version.ts";
import { ran } from "../ran.ts";

const ROOT = join(import.meta.dir, "..", "..");
const MARKER = "__VERSION__";

test("the page's source writes no version number, only the marker", () => {
  const page = readFileSync(join(ROOT, "site", "index.html"), "utf8");
  expect(page).not.toMatch(/\bv?\d+\.\d+\.\d+, early|Version \d/);
  expect(page).toContain(MARKER);
});

test("the built site names package.json's version, in the hero and the footer, and keeps no marker", async () => {
  const out = mkdtempSync(join(tmpdir(), "site-"));
  try {
    const built = await ran(["sh", join(ROOT, "scripts", "build-site.sh"), out], { deadlineMs: 30_000 });
    expect(built.err).toBe("");
    expect(built.code).toBe(0);
    const page = readFileSync(join(out, "index.html"), "utf8");
    expect(page).toContain(`v${VERSION}, early`);
    expect(page).toContain(`Version ${VERSION}, early`);
    const texts = readdirSync(out).filter((f) => /\.(html|js|css)$/.test(f));
    for (const f of texts) expect(readFileSync(join(out, f), "utf8")).not.toContain(MARKER);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
