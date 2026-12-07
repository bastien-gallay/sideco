/**
 * sideco.dev names the version in one place, package.json (T504, S465): the page
 * holds a marker the site's build replaces, so a release never leaves the page behind.
 * Each page names its style and script by their content, so a deploy reaches the next visit (T511).
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHash } from "node:crypto";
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

let out: string;
let built: Awaited<ReturnType<typeof ran>>;

beforeAll(async () => {
  out = mkdtempSync(join(tmpdir(), "site-"));
  built = await ran(["sh", join(ROOT, "scripts", "build-site.sh"), out], { deadlineMs: 30_000 });
});

afterAll(() => rmSync(out, { recursive: true, force: true }));

test("the built site names package.json's version, in the hero and the footer, and keeps no marker", () => {
  expect(built.err).toBe("");
  expect(built.code).toBe(0);
  const page = readFileSync(join(out, "index.html"), "utf8");
  expect(page).toContain(`v${VERSION}, early`);
  expect(page).toContain(`Version ${VERSION}, early`);
  const texts = readdirSync(out).filter((f) => /\.(html|js|css)$/.test(f));
  for (const f of texts) expect(readFileSync(join(out, f), "utf8")).not.toContain(MARKER);
});

test("each built page names style.css, docs.css and main.js by a hash of their content", () => {
  const hash = (file: string) =>
    createHash("sha256")
      .update(readFileSync(join(out, file)))
      .digest("hex")
      .slice(0, 10);
  const pages = readdirSync(out, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".html"));
  expect(pages.length).toBeGreaterThan(2);
  let named = 0;
  for (const page of pages) {
    const html = readFileSync(join(out, page), "utf8");
    for (const m of html.matchAll(/(?:href|src)="\/?((?:style|docs)\.css|main\.js)([^"]*)"/g)) {
      expect(`${page}: ${m[1]}${m[2]}`).toEndWith(`${m[1]}?v=${hash(m[1] as string)}`);
      named++;
    }
  }
  expect(named).toBeGreaterThan(pages.length);
});
