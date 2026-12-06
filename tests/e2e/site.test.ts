/**
 * sideco.dev on a phone (T505, S465): the install commands fit a 390 px screen,
 * the hero says where to run its command, and a copy the browser refuses says so.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, type Page } from "playwright-core";
import { ran } from "../ran.ts";

const ROOT = join(import.meta.dir, "..", "..");
let out: string;
let server: ReturnType<typeof Bun.serve>;
let browser: Browser;
let page: Page;

// Building the site and starting Chrome take more than bun's 5 s under a loaded CI.
setDefaultTimeout(30_000);

beforeAll(async () => {
  out = mkdtempSync(join(tmpdir(), "site-e2e-"));
  const built = await ran(["sh", join(ROOT, "scripts", "build-site.sh"), out], { deadlineMs: 30_000 });
  expect(built.code).toBe(0);
  server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (req) => {
      const path = new URL(req.url).pathname;
      return new Response(Bun.file(join(out, path === "/" ? "index.html" : path)));
    },
  });
  browser = await chromium.launch({ channel: "chrome", headless: true });
  page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.addInitScript(() => {
    navigator.clipboard.writeText = () => Promise.reject(new DOMException("denied", "NotAllowedError"));
  });
  await page.goto(server.url.href, { waitUntil: "domcontentloaded" });
});

afterAll(async () => {
  await browser?.close();
  server?.stop(true);
  rmSync(out, { recursive: true, force: true });
});

// Every command block, the hidden tabs shown, and those that run past their own
// edge, their box's or the screen's.
const overflows = () =>
  page.evaluate(() => {
    for (const panel of document.querySelectorAll<HTMLElement>("[role=tabpanel]")) panel.hidden = false;
    const blocks = [...document.querySelectorAll(".cmd__text, .term pre")];
    const past = (el: Element) => {
      const box = el.closest(".cmd, .term")?.getBoundingClientRect();
      const own = el.getBoundingClientRect();
      return el.scrollWidth > el.clientWidth || (box && own.right > box.right) || own.right > innerWidth;
    };
    return { blocks: blocks.length, over: blocks.filter(past).map((el) => el.textContent?.slice(0, 40)) };
  });

test("from 390 px up, the hero's command and every install command show whole, with no sideways scroll", async () => {
  for (const width of [390, 700, 900, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect({ width, ...(await overflows()) }).toEqual({ width, blocks: 4, over: [] });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload({ waitUntil: "domcontentloaded" });
});

test("the hero says, under its command, to run it in a terminal and not inside a session", async () => {
  const note = page.locator(".hero .cmd__note");
  expect(await note.isVisible()).toBe(true);
  expect(await note.textContent()).toContain("not inside a session");
});

test("a copy the browser refuses selects the command and says so under it, above the source link", async () => {
  await page.locator(".hero [data-copy]").click();
  const status = page.locator(".hero .copy-status");
  await status.waitFor({ state: "visible", timeout: 2000 });
  expect(await status.textContent()).toContain("selected");
  expect(await page.evaluate(() => getSelection()?.toString())).toContain(
    "claude plugin install sideco@sideco",
  );
  const top = (selector: string) =>
    page.$eval(selector, (el) => {
      const box = el.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom };
    });
  const cmd = await top(".hero .cmd");
  const said = await top(".hero .copy-status");
  const link = await top(".hero .link-arrow");
  expect(said.top).toBeGreaterThanOrEqual(cmd.bottom);
  expect(link.top).toBeGreaterThanOrEqual(said.bottom);
});
