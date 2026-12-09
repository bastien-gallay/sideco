/**
 * sideco.dev on a phone (T505, S465): the install commands fit a 390 px screen,
 * the hero says where to run its command, and a copy the browser refuses says so.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, type Page } from "playwright-core";
import { binaryName, TARGETS } from "../../scripts/build-binaries.ts";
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

// Every command block, the hidden tabs and systems shown, and those that run past their own
// edge, their box's or the screen's.
const overflows = () =>
  page.evaluate(() => {
    for (const shown of document.querySelectorAll<HTMLElement>("[role=tabpanel], [data-for]"))
      shown.hidden = false;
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
    expect({ width, ...(await overflows()) }).toEqual({ width, blocks: 8, over: [] });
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

// Each workshop at the size of the page, twice as sharp: a card reads as in Sideco (T506).
const shownAt = () =>
  page.evaluate(async () => {
    const sizes: string[] = [];
    for (const tab of document.querySelectorAll<HTMLElement>(".ws__item")) {
      tab.click();
      const img = document.querySelector<HTMLImageElement>("[data-ws-img]");
      if (!img) return ["no stage"];
      while (!img.src.endsWith(tab.dataset.src ?? "") || img.closest("[data-swapping]"))
        await new Promise((done) => requestAnimationFrame(done));
      await img.decode();
      sizes.push(`${img.naturalWidth / img.clientWidth}`);
    }
    return sizes;
  });

test("every workshop shows its board 1:1, on a wide screen as on a phone", async () => {
  for (const width of [1440, 1120, 700, 390]) {
    await page.setViewportSize({ width, height: 900 });
    expect({ width, scale: await shownAt() }).toEqual({ width, scale: Array(7).fill("2") });
  }
});

test("on a phone the hero shows one card, its thread and Send to Claude, still, and fetches no film", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  const films: string[] = [];
  const fetched = (req: { url: () => string }) => {
    if (/sideco-loop/.test(req.url())) films.push(req.url());
  };
  page.on("request", fetched);
  await page.reload({ waitUntil: "load" });
  await Bun.sleep(500);
  page.off("request", fetched);
  const still = page.locator(".window--hero img");
  expect(await still.isVisible()).toBe(true);
  expect(await still.evaluate((img) => (img as HTMLImageElement).currentSrc)).toEndWith(
    "/img/sideco-card-thread.png",
  );
  expect(await still.getAttribute("alt")).toStartWith("One card of a flow");
  expect(await page.locator(".window--hero video").isVisible()).toBe(false);
  expect(await page.locator(".window__pause").isVisible()).toBe(false);
  expect(films).toEqual([]);
});

test("in the dark, each workshop and the phone's still show their dark take (T623)", async () => {
  await page.emulateMedia({ colorScheme: "dark" });
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.reload({ waitUntil: "load" });
    const shown = await page.evaluate(async () => {
      const takes: string[] = [];
      for (const tab of document.querySelectorAll<HTMLElement>(".ws__item")) {
        tab.click();
        const img = document.querySelector<HTMLImageElement>("[data-ws-img]");
        if (!img) return ["no stage"];
        while (!img.src.endsWith(tab.dataset.src ?? "") || img.closest("[data-swapping]"))
          await new Promise((done) => requestAnimationFrame(done));
        await img.decode();
        takes.push(img.currentSrc.replace(/^.*\/img\//, ""));
      }
      return takes;
    });
    expect(shown).toHaveLength(7);
    for (const take of shown) expect(take).toMatch(/^ws-[a-z]+-dark\.png$/);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: "load" });
    const still = page.locator(".window--hero img");
    expect(await still.evaluate((img) => (img as HTMLImageElement).currentSrc)).toEndWith(
      "/img/sideco-card-thread-dark.png",
    );
  } finally {
    await page.emulateMedia({ colorScheme: "light" });
  }
});

// On a wide screen the hero is a film, twice as sharp as it shows, at the size of the page (T509).
const film = () =>
  page.$eval(".window--hero video", (video) => {
    const v = video as HTMLVideoElement;
    return { playing: !v.paused, sharp: v.videoWidth / v.clientWidth, src: v.currentSrc.replace(/.*\//, "") };
  });

test("on a wide screen the hero plays its film at twice its shown size, and Pause holds it", async () => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload({ waitUntil: "load" });
  await page.waitForFunction(
    () => (document.querySelector(".window--hero video") as HTMLVideoElement)?.currentTime > 0,
    null,
    { timeout: 5000 },
  );
  expect(await film()).toEqual({ playing: true, sharp: 2, src: "sideco-loop-dark.webm" });
  expect(await page.locator(".window--hero img").isVisible()).toBe(false);
  const pause = page.locator(".window__pause");
  await pause.click();
  expect({ playing: (await film()).playing, says: await pause.textContent() }).toEqual({
    playing: false,
    says: "Play",
  });
  await pause.click();
  expect({ playing: (await film()).playing, says: await pause.textContent() }).toEqual({
    playing: true,
    says: "Pause",
  });
});

test("with reduced motion the film waits on its first picture until Play", async () => {
  const still = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await still.goto(server.url.href, { waitUntil: "load" });
  const video = still.locator(".window--hero video");
  expect(
    await video.evaluate((v) => ({
      paused: (v as HTMLVideoElement).paused,
      poster: (v as HTMLVideoElement).poster.replace(/.*\//, ""),
    })),
  ).toEqual({
    paused: true,
    poster: "sideco-loop-dark-poster.jpg",
  });
  const play = still.locator(".window__pause");
  expect(await play.textContent()).toBe("Play");
  await play.click();
  expect({
    playing: await video.evaluate((v) => !(v as HTMLVideoElement).paused),
    says: await play.textContent(),
  }).toEqual({
    playing: true,
    says: "Pause",
  });
  await still.close();
});

// The workshops' heading counts the tabs it shows; on a phone their strip says it goes on (T507).
test("the workshops' heading names as many workshops as the list shows", async () => {
  const words = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
  const tabs = await page.locator(".ws__item").count();
  expect(await page.locator("#ws-title").textContent()).toStartWith(`${words[tabs]} of nine workshops`);
});

test("on a phone the strip of workshops fades at the edge it scrolls on, and only there", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  const strip = page.locator(".ws__list");
  await strip.evaluate((el) => el.scrollTo({ left: 0, behavior: "instant" }));
  await page.waitForFunction(
    () => document.querySelector(".ws__list")?.getAttribute("data-more") === "end",
    null,
    { timeout: 2000 },
  );
  await strip.evaluate((el) => el.scrollTo({ left: el.scrollWidth, behavior: "instant" }));
  await page.waitForFunction(
    () => document.querySelector(".ws__list")?.getAttribute("data-more") === "start",
    null,
    { timeout: 2000 },
  );
  expect(await strip.evaluate((el) => getComputedStyle(el).maskImage)).toContain("gradient");
  await strip.evaluate((el) => el.scrollTo({ left: 0, behavior: "instant" }));
  await page.locator(".ws__item").nth(4).click();
  const clear = await page.evaluate(() => {
    const strip = document.querySelector(".ws__list")?.getBoundingClientRect();
    const tab = document.querySelectorAll(".ws__item")[4]?.getBoundingClientRect();
    return Boolean(strip && tab && tab.right <= strip.right - 40 && tab.left >= strip.left);
  });
  expect(clear).toBe(true);
});

// The Binary tab offers every file a release carries, each with the command for its system (T508).
test("the Binary tab offers each system a release builds, the command naming its file", async () => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("#t-binary").click();
  const offered: string[] = [];
  for (const choice of await page.locator("#p-binary [data-system]").all()) {
    await choice.click();
    expect(await choice.getAttribute("aria-pressed")).toBe("true");
    const shown = await page
      .locator("#p-binary .term")
      .evaluateAll((terms) => terms.filter((t) => t.getClientRects().length > 0).length);
    expect(shown).toBe(1);
    const command = await page.locator("#p-binary .term:not([hidden]) pre").textContent();
    const file = await choice.getAttribute("data-system");
    expect(command).toContain(`releases/latest/download/${file}`);
    offered.push(file ?? "");
  }
  expect(offered.sort()).toEqual(TARGETS.map(binaryName).sort());
});

test("agy is named for what it is where the page offers it", async () => {
  expect(await page.locator("#p-mcp").textContent()).toContain("agy (Antigravity)");
});

// "On your machine" says each fact in one line; the rest waits behind it, closed (T510).
test("on your machine, each fact reads in one line, its detail folded under it", async () => {
  const lines = () =>
    page.locator("#local .fact").evaluateAll((facts) =>
      facts.map((fact) => {
        const line = fact.querySelector(".fact__line");
        const details = fact.querySelector("details");
        const height = line?.getBoundingClientRect().height ?? 0;
        const lineHeight = line ? Number.parseFloat(getComputedStyle(line).lineHeight) : 0;
        return { lines: Math.round(height / lineHeight), folded: details !== null && !details.open };
      }),
    );
  for (const width of [1440, 768, 390, 360]) {
    await page.setViewportSize({ width, height: 900 });
    expect({ width, facts: await lines() }).toEqual({
      width,
      facts: Array(4).fill({ lines: 1, folded: true }),
    });
  }
  const first = page.locator("#local .fact details").first();
  await first.locator("summary").click();
  expect(await first.evaluate((d) => (d as HTMLDetailsElement).open)).toBe(true);
  expect(await first.locator("p").isVisible()).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
});

// The nav leads to every section at every width, a phone's included, in one row each (T511).
test("the nav names every section at every width, each whole inside the nav, on one line", async () => {
  const links = () =>
    page.evaluate(() => {
      const nav = document.querySelector(".nav nav")?.getBoundingClientRect();
      return [...document.querySelectorAll(".nav__links a")].map((a) => {
        const box = a.getBoundingClientRect();
        const inside =
          nav !== undefined && box.left >= nav.left && box.right <= nav.right && box.right <= innerWidth;
        return { shown: box.width > 0, inside, top: Math.round(box.top), height: Math.round(box.height) };
      });
    });
  for (const width of [1440, 768, 641, 640, 390, 360, 340, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const all = await links();
    expect({ width, all: all.map(({ shown, inside }) => ({ shown, inside })) }).toEqual({
      width,
      all: Array(4).fill({ shown: true, inside: true }),
    });
    expect({
      width,
      tops: new Set(all.map((l) => l.top)).size,
      heights: new Set(all.map((l) => l.height)).size,
    }).toEqual({ width, tops: 1, heights: 1 });
  }
  await page.setViewportSize({ width: 390, height: 844 });
});

// In "When you send", the eye runs down the conditions to find its own, then reads across (T511).
test("the send table shows the condition in the text colour and the consequence muted", async () => {
  const colours = await page
    .locator(".send__table tbody tr")
    .first()
    .locator("td")
    .evaluateAll((cells) => cells.map((td) => getComputedStyle(td).color));
  const textThenMuted = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const probe = document.createElement("i");
    document.body.append(probe);
    const colour = (v: string) => {
      probe.style.color = root.getPropertyValue(v);
      return getComputedStyle(probe).color;
    };
    const both = [colour("--text"), colour("--muted")];
    probe.remove();
    return both;
  });
  expect(colours).toEqual(textThenMuted);
});

// The page wears the board's own forms, not a generic dev tool's (T512): no squared paper behind
// the hero, the Sideco mark where window dots were, Claude's blue outline on the film it lands.
test("the hero has no grid, a modest headline, and lands with Claude's outline", async () => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const hero = await page.evaluate(() => {
    const window = document.querySelector(".window--hero") as HTMLElement;
    return {
      grid: [
        getComputedStyle(document.querySelector(".hero") as Element, "::before").content,
        getComputedStyle(document.querySelector(".hero") as Element).backgroundImage,
      ],
      title: Number.parseFloat(getComputedStyle(document.querySelector(".hero__title") as Element).fontSize),
      animations: getComputedStyle(window).animationName.split(", "),
    };
  });
  expect(hero.grid).toEqual(["none", "none"]);
  expect(hero.title).toBeLessThanOrEqual(56);
  expect(hero.animations).toContain("fresh");
  await page.setViewportSize({ width: 390, height: 844 });
});

test("every window bar carries the Sideco mark, and no window dots", async () => {
  expect(await page.locator(".window__dots").count()).toBe(0);
  const bars = await page.locator(".window__bar").count();
  expect(bars).toBeGreaterThan(1);
  expect(await page.locator(".window__bar .window__mark").count()).toBe(bars);
});

// "Your first board" ends on the board's turn bar: the words for Claude, and the blue button beside them.
test("the first board's prompt sits in a turn bar whose blue button copies it", async () => {
  const bar = page.locator(".first .turnbar");
  await bar.locator("[data-copy]").click();
  expect(await page.evaluate(() => getSelection()?.toString().trim())).toBe(
    "Let's model the checkout flow on the Sideco board",
  );
  expect(await page.locator(".first .copy-status").textContent()).toContain("refused");
});

// The loop can be tried before anything is installed: the hero's second action opens the demo (T521).
test("the hero offers the demo under the install command, at the demo's root", async () => {
  const demo = page.locator(".hero__actions .link-arrow");
  expect((await demo.textContent())?.trim()).toBe("Try it in your browser");
  expect(await demo.getAttribute("href")).toBe("https://demo.sideco.dev/");
  expect(
    await page.locator(".hero__meta a[href='https://github.com/bastien-gallay/sideco']").textContent(),
  ).toBe("on GitHub");
});
