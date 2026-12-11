/**
 * One working session, end to end, in a real browser: the agent writes from the
 * terminal side, the human edits in the page, and each sees the other.
 *
 * Needs a local port and Chrome: run it outside the sandbox (`bun run test:e2e`).
 * Screenshots go to $SIDECO_SHOTS when set.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, type Locator, type Page } from "playwright-core";
import { pastWelcome } from "../../scripts/welcomed.ts";
import { parseBatch } from "../../src/cli/argv.ts";
import { initRoot } from "../../src/cli/client.ts";
import { runHook } from "../../src/cli/hook.ts";
import type { Recorded } from "../../src/domain/events.ts";
import { FORMATS } from "../../src/domain/formats.ts";
import type { Locale } from "../../src/domain/i18n.ts";
import { JUST_HIDDEN_MS } from "../../src/domain/links.ts";
import { mint } from "../../src/domain/minting.ts";
import type { Workspace } from "../../src/domain/workspace.ts";
import { GO_WAIT_MS } from "../../src/server/go.ts";
import { dataDir, type Running, start, workspaces } from "../../src/server/start.ts";

// Playwright gives up first (4 s) and says which locator it was waiting for.
setDefaultTimeout(20_000);

const SHOTS = process.env.SIDECO_SHOTS;
const SESSION = "s1";

let root: string;
let running: Running;
let browser: Browser;
let page: Page;
const problems: string[] = [];
/** The files the page asked the companion to open (T327): a test opens none on this machine. */
const openedFiles: string[] = [];

/** The ids a batch made, in order. Ids are given once in the project: a test reads them, never guesses them. */
type Made = [string, string, string, string, string, string, string, string, ...string[]];

/** A pixel pasted in a field, as the clipboard gives it (T345). */
async function pastePixel(field: Locator): Promise<void> {
  await field.evaluate((f: HTMLTextAreaElement) => {
    const pixel =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const bytes = Uint8Array.from(atob(pixel), (c) => c.charCodeAt(0));
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([bytes], "écran.png", { type: "image/png" }));
    f.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  });
}

/** No frame is drawn until releaseFrames, as on a busy runner: what waits for a paint waits (T444, T450). */
async function holdFrames(): Promise<void> {
  await page.evaluate(() => {
    const frames = window as unknown as {
      held: FrameRequestCallback[];
      painted: typeof requestAnimationFrame;
    };
    frames.held = [];
    frames.painted = window.requestAnimationFrame;
    window.requestAnimationFrame = (callback) => frames.held.push(callback);
  });
}

/** The frames held are drawn, and the next ones as they come. */
async function releaseFrames(): Promise<void> {
  await page.evaluate(() => {
    const frames = window as unknown as {
      held: FrameRequestCallback[];
      painted: typeof requestAnimationFrame;
    };
    window.requestAnimationFrame = frames.painted;
    for (const callback of frames.held.splice(0)) callback(performance.now());
  });
}

/** The agent's side: a script in the CLI grammar, posted as one batch. Gives the ids it made, in order. */
async function agent(script: string, board?: string): Promise<Made> {
  const response = await fetch(`${running.url}/api/commands`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ actor: "agent", session: SESSION, commands: parseBatch(script, board) }),
  });
  if (!response.ok) throw new Error(`agent batch refused: ${await response.text()}`);
  const { minted } = (await response.json()) as { minted: (string | null)[] };
  return minted.filter((id): id is string => id !== null) as Made;
}

/** Claude Code's side: one hook event, through the code the plugin runs; `rewake` for the hook parked in the background. */
function hook(payload: Record<string, unknown>, rewake = false): ReturnType<typeof runHook> {
  return runHook({ session_id: SESSION, cwd: root, ...payload }, {}, rewake);
}

const workspace = async (): Promise<Workspace> =>
  (await (await fetch(`${running.url}/api/workspace`)).json()) as Workspace;

/** What the agent would be told now, without marking it as read. */
const pending = async (): Promise<string> =>
  ((await (await fetch(`${running.url}/api/changes?session=${SESSION}`)).json()) as { text: string }).text;

const card = (id: string) => page.locator(`g.card[data-id="${id}"]`);
/** A discussion of the Notes tab unfolded, its line clicked if it was folded: one is open at a time (T516). */
async function openThread(id: string): Promise<void> {
  await page.locator(`.notes .thread[data-thread="${id}"]`).waitFor();
  const folded = page.locator(`.notes .thread.is-folded[data-thread="${id}"] .thread-line`);
  if ((await folded.count()) === 0) return;
  const on = await page.locator(`.notes .thread[data-thread="${id}"]`).getAttribute("data-on");
  await folded.click();
  // Its line chose its card too: the discussion is used once the page has painted that choice.
  const current = on && (await card(on).count()) > 0 ? ".is-current" : "";
  await page.locator(`.notes .thread${current}[data-thread="${id}"]:not(.is-folded)`).waitFor();
}
const paletteType = (label: string) =>
  page
    .locator("button.type")
    .filter({ has: page.locator(".type-label", { hasText: new RegExp(`^${label}$`) }) });
const status = () => page.locator(".status-text");

/** The history is a tab of the right panel: open it before stepping through it. */
async function openHistory(): Promise<void> {
  await page.locator("#tab-history").click();
  await page.locator(".history-list").waitFor();
}

async function shot(name: string): Promise<void> {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
}

async function typeInEditor(text: string): Promise<void> {
  const editor = page.locator("textarea.card-editor");
  await editor.waitFor({ state: "visible" });
  await editor.fill(text);
  await editor.press("Enter");
}

/**
 * A diagram's Snap switch, then Shift and an arrow on a card (T671): the board placed by hand, as the journal
 * says, and the card one nudge further that way, where the journal keeps it.
 */
async function snapThenNudge(board: string, id: string, key: "ArrowRight" | "ArrowDown"): Promise<void> {
  const snap = page.locator(".palette button.snap");
  await snap.click();
  await until(
    `${board} is Snap`,
    async () => (await workspace()).boards.find((b) => b.id === board)?.byHand === true,
  );
  await until("the switch says so", async () => (await snap.getAttribute("aria-pressed")) === "true");
  await until(`${id} has its place`, async () => (await elementOf(board, id))?.at !== undefined);
  const before = (await elementOf(board, id))?.at ?? { x: 0, y: 0 };
  const axis = key === "ArrowRight" ? "x" : "y";
  await card(id).focus();
  await page.keyboard.press(`Shift+${key}`);
  await until(`${id} moved, as the journal keeps it`, async () => {
    const at = (await elementOf(board, id))?.at;
    return at !== undefined && at[axis] > before[axis];
  });
}

/** Back on the board the tests after this one read, where the suite has it; run alone, there is none. */
async function backToCommande(): Promise<void> {
  if ((await page.locator(".board-picker select option[value='commande']").count()) === 0) return;
  await page.locator(".board-picker select").selectOption("commande");
  await card("R1").waitFor();
}

/** Polls from this side: a predicate that awaits cannot run inside `page.waitForFunction`. */
async function until(what: string, holds: () => Promise<boolean>): Promise<void> {
  for (let attempt = 0; attempt < 80; attempt++) {
    if (await holds()) return;
    await Bun.sleep(50);
  }
  throw new Error(`still not true after 4 s: ${what}`);
}

/**
 * Waits for the page to leave a board just removed. Run alone, a test's board may be
 * the only one: the picker goes with it (T381, T403).
 */
async function leftBoard(board: string): Promise<void> {
  // One read in the page: the picker may go between two reads, and a locator would then wait for it.
  await until(`the page has left the board ${board} removed`, () =>
    page.evaluate(
      (gone) => document.querySelector<HTMLSelectElement>(".board-picker select")?.value !== gone,
      board,
    ),
  );
}

const elementOf = async (boardId: string, id: string) =>
  (await workspace()).boards.find((b) => b.id === boardId)?.elements.find((e) => e.id === id);

/** A card's box once it has stopped gliding to its place. */
async function settled(id: string): Promise<{ x: number; y: number; width: number; height: number }> {
  return steady(card(id), `card ${id}`);
}

/** Where something drawn is once it stays put: a redraw, a panel folding or a scroll can still be moving it. */
async function steady(
  drawn: Locator,
  what: string,
): Promise<{ x: number; y: number; width: number; height: number }> {
  let last = await drawn.boundingBox();
  for (let attempt = 0; attempt < 40; attempt++) {
    await Bun.sleep(60);
    const now = await drawn.boundingBox();
    if (last && now && now.x === last.x && now.y === last.y) return now;
    last = now;
  }
  throw new Error(`${what} never settled`);
}

async function dragTo(id: string, x: number, y: number): Promise<void> {
  const box = await settled(id);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 12 });
  await page.mouse.up();
}

async function centre(id: string): Promise<{ x: number; y: number }> {
  const box = await settled(id);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** `SIDECO_SLOW=6` runs the page six times slower, as a loaded CI runner does: a race shows up here first. */
async function slowDown(tab: Page): Promise<void> {
  const rate = Number(process.env.SIDECO_SLOW ?? 1);
  if (rate > 1)
    await (await tab.context().newCDPSession(tab)).send("Emulation.setCPUThrottlingRate", { rate });
}

beforeAll(async () => {
  root = initRoot(realpathSync(mkdtempSync(join(tmpdir(), "sideco-e2e-"))));
  running = await start(root, 0, {
    openFile: async (path) => {
      openedFiles.push(path);
      return true;
    },
  });
  browser = await chromium.launch({ channel: "chrome", headless: true });
  page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  page.setDefaultTimeout(4000);
  await slowDown(page);
  // The first steps (T529) lie over the foot of a board: closed here, opened by their own test in a browser of its own.
  await pastWelcome(page);
  // The guides' tag (T530) the same, for every workshop: shown to its own test.
  await page.addInitScript(
    (ids) => localStorage.setItem("sideco.guides-seen", JSON.stringify(ids)),
    FORMATS.map((format) => format.id),
  );
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    // Where the human writes, a word the page sends on its own (T449): named, so a restart can forgive its cut.
    const writing = message.location().url.endsWith("/api/writing") ? " (api/writing)" : "";
    if (message.type() === "error") problems.push(`console: ${message.text()}${writing}`);
  });
  await page.goto(running.url);
}, 30_000);

afterAll(async () => {
  await browser?.close();
  running?.stop();
  rmSync(root, { recursive: true, force: true });
});

describe("first look", () => {
  test("an empty companion says what it is for and offers the workshops", async () => {
    await page.locator(".home h1").waitFor();
    expect(await page.locator(".home h1").textContent()).toBe("What do you want to model?");
    expect(await page.locator(".home .format-name").allTextContents()).toEqual([
      "Event Storming",
      "Flow",
      "Kanban",
      "Story Mapping",
      "Retrospective",
      "Impact / Effort",
      "C4 · System context",
      "C4 · Containers",
      "Classes",
      "Sequence",
    ]);
    expect(await status().textContent()).toBe("No Claude Code session linked");
    await shot("01-empty");
  });
});

describe("the agent writes, the page follows", () => {
  test("a session starting in the terminal shows up in the page", async () => {
    const started = await hook({ hook_event_name: "SessionStart", source: "startup" });
    expect(started.stdout).toContain(running.url);
    await page.waitForFunction(
      () => document.querySelector(".status-text")?.textContent === "Claude is idle",
    );
  });

  test("a board the agent creates opens by itself, with its stickies and links", async () => {
    await agent(
      [
        'board new "Passage de commande" --format event-storming --id commande',
        'add actor "Client" --col 1',
        'add command "Passer commande" --col 1',
        'add event "Commande passée" --col 1',
        'add policy "Réserver le stock" --col 2',
        'add command "Réserver" --col 2',
        'add event "Stock réservé" --col 2',
        "link C1 E1",
        "link E1 R1",
        "link R1 C2",
        "link C2 E2",
      ].join("\n"),
    );
    await card("E2").waitFor();
    expect(await page.locator("g.card").count()).toBe(6);
    expect(await page.locator("g.conn").count()).toBe(4);
    expect(await card("E1").textContent()).toContain("Commande passée");
    expect(await page.title()).toBe("Passage de commande · Sideco");
    expect(page.url()).toEndWith("#/b/commande");
  });

  test("one more sticky from the terminal is on screen in well under half a second", async () => {
    const before = performance.now();
    await agent('add hotspot "Et si le stock manque ?" --col 2', "commande");
    await card("H1").waitFor();
    const elapsed = performance.now() - before;
    console.log(`agent write → visible in the page: ${elapsed.toFixed(0)} ms`);
    expect(elapsed).toBeLessThan(500);
    expect(await card("H1").getAttribute("class")).toContain("is-fresh");
  });

  test("the agent points at what it wants discussed", async () => {
    await agent('focus R1 --why "Qui décide de réserver ?"', "commande");
    await page.locator(".focus-bar").waitFor({ state: "visible" });
    expect(await page.locator(".focus-bar").textContent()).toContain("Focus: R1 — Qui décide de réserver ?");
    expect(await card("R1").getAttribute("class")).toContain("is-focus");
    expect(await card("E1").getAttribute("class")).toContain("is-dim");
    await shot("02-agent-wrote");
    await page.locator(".focus-bar button", { hasText: "Clear the focus" }).click();
    await page.locator(".focus-bar").waitFor({ state: "hidden" });
    await agent("pass", "commande");
  });

  test("the reader points too, by F; copies the link; and puts Claude's focus aside without losing it (S334, S335)", async () => {
    const [a, b, c] = await agent(
      'board new "Viser" --format kanban --id viser\nadd task "Un" --lane todo\nadd task "Deux" --lane todo\nadd task "Trois" --lane todo',
    );
    await page.locator(".board-picker select").selectOption("viser");
    const bar = page.locator(".focus-bar");
    const focus = async () => (await workspace()).boards.find((x) => x.id === "viser")?.focus ?? null;
    const has = (id: string, name: string) => card(id).evaluate((g, cls) => g.classList.contains(cls), name);
    // F on a card with no focus yet points at it.
    await card(c).click();
    await page.keyboard.press("f");
    await until("the card in focus", async () => (await focus())?.ids.join() === c);
    await bar.waitFor({ state: "visible" });
    await until("the bar says the card", async () =>
      ((await bar.textContent()) ?? "").includes(`Focus: ${c}`),
    );
    await bar.locator("button", { hasText: "Clear the focus" }).click();
    await bar.waitFor({ state: "hidden" });
    // Claude points, with its reason; F adds the card chosen to what is pointed at, and the reason stays.
    await agent(`focus ${a} --why "À trancher" --board viser`);
    await bar.waitFor({ state: "visible" });
    await card(b).click();
    await page.keyboard.press("f");
    await until("two cards in focus", async () => (await focus())?.ids.join() === `${a},${b}`);
    expect((await focus())?.reason).toBe("À trancher");
    await until("the bar says both", async () =>
      ((await bar.textContent()) ?? "").includes(`Focus: ${a}, ${b} — À trancher`),
    );
    await until(
      "the card added is lit, not dimmed",
      async () => (await has(b, "is-focus")) && !(await has(b, "is-dim")),
    );
    await shot("72-focus-bar");
    // The Detail tab says it with a button, for who has no keyboard at hand: pressed, the card leaves the focus.
    await page.getByRole("tab", { name: "Detail" }).click();
    const detail = page.locator(".card-panel");
    await detail.getByRole("button", { name: "Take out of the focus (F)" }).click();
    await until("one card in focus again", async () => (await focus())?.ids.join() === a);
    await detail.getByRole("button", { name: "Put in the focus (F)" }).waitFor();
    // Pressed, the button is drawn again with its other word, and the keyboard is still on it.
    await until("the keyboard on the button", () =>
      page.evaluate(() => document.activeElement?.classList.contains("focus-toggle") ?? false),
    );
    // The link of the focus: the card pointed at, when it is one.
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: async (text: string) => void document.body.setAttribute("data-copied", text) },
      });
    });
    await bar.locator("button", { hasText: "Copy the link" }).click();
    await until("the link copied", async () =>
      ((await page.locator("body").getAttribute("data-copied")) ?? "").endsWith(`#/b/viser/${a}`),
    );
    // Put aside, the focus leaves the board of this reader and stays Claude's: nothing is dimmed, a word recalls it.
    expect(await has(c, "is-dim")).toBe(true);
    await bar.locator("button", { hasText: "Put aside" }).click();
    await until("nothing dimmed", async () => !(await has(c, "is-dim")) && !(await has(a, "is-focus")));
    expect(await bar.textContent()).toContain("Focus put aside: 1 card");
    // The button pressed is gone: the keyboard is on the one that took its place.
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Show it");
    expect((await focus())?.ids).toEqual([a]);
    await shot("71-focus-aside");
    await bar.locator("button", { hasText: "Show it" }).click();
    await until("the focus back", async () => (await has(c, "is-dim")) && (await has(a, "is-focus")));
    // A focus Claude sets anew is shown, whatever was put aside.
    await bar.locator("button", { hasText: "Put aside" }).click();
    await agent(`focus ${b} --why "Autre" --board viser`);
    await until("the new focus shown", async () => has(b, "is-focus"));
    // A focus put aside, lifted, then set again just the same, is shown: it is a new one.
    await bar.locator("button", { hasText: "Put aside" }).click();
    await agent("focus --board viser");
    await bar.waitFor({ state: "hidden" });
    await agent(`focus ${b} --why "Autre" --board viser`);
    await until("the same focus shown again", async () => has(b, "is-focus"));
    // With no card chosen, F takes the card the keyboard is on, as the other keys of a card do.
    await page.keyboard.press("Escape");
    await card(c).focus();
    await page.keyboard.press("f");
    await until(
      "the card under the keyboard in focus",
      async () => (await focus())?.ids.join() === `${b},${c}`,
    );
    await agent("focus --board viser");
    await bar.waitFor({ state: "hidden" });
    // Back where the tests that follow are.
    await page.locator(".board-picker select").selectOption("commande");
    await card("R1").waitFor();
    await agent("board rm viser");
  });

  test("a column longer than the window says how many of its cards are out of sight, and takes there (S306)", async () => {
    const adds = Array.from({ length: 24 }, (_, i) => `add task "Carte ${i + 1}" --lane todo`).join("\n");
    await agent(`board new "Longue" --format kanban --id longue\nadd task "Seule" --lane doing\n${adds}`);
    await page.locator(".board-picker select").selectOption("longue");
    const below = page.locator(".unseen-chip.is-below");
    // Each column counts for itself: the short one too, once its card has gone under its heading.
    const above = page.locator('.unseen-chip.is-above[aria-label$="To do"]');
    const count = async (chip: typeof below) => Number(((await chip.textContent()) ?? "").replace(/\D/g, ""));
    // The long column alone says it: so many cards lower; the short one says nothing.
    // The count is read once the board has settled: the cards arrive in a batch.
    let hidden = 0;
    await until("the long column counts its cards lower, alone", async () => {
      if ((await below.count()) !== 1 || (await page.locator(".unseen-chip.is-above").count()) !== 0)
        return false;
      const now = await count(below);
      const settled = now > 3 && now === hidden;
      hidden = now;
      return settled && (await below.getAttribute("aria-label")) === `${now} cards lower in To do`;
    });
    // Pressed, it brings the next ones into view: fewer are lower, some are now higher.
    await below.click();
    await until(
      "fewer lower, some higher",
      async () =>
        (await above.count()) === 1 && ((await below.count()) === 0 || (await count(below)) < hidden),
    );
    expect(await above.getAttribute("aria-label")).toContain("cards higher in To do");
    // The cards slide to their place: the picture is taken once they are there.
    await page.waitForTimeout(400);
    await shot("74-unseen");
    // By the keyboard: the count pressed keeps the keyboard, so Enter goes on down the column.
    if ((await below.count()) === 1) {
      await below.focus();
      await page.keyboard.press("Enter");
      await until("the keyboard still on a count", () =>
        page.evaluate(() => document.activeElement?.classList.contains("unseen-chip") ?? false),
      );
    }
    // Pressed again and again, the count of those higher brings the reader back to the top.
    await until("back at the top", async () => {
      // The column slides up after each press; the last one takes the count away mid-slide: a press that finds
      // it gone is not missed, the loop looks again (T554).
      if ((await above.count()) === 1) await above.click({ timeout: 500 }).catch(() => undefined);
      return (await page.locator(".unseen-chip.is-above").count()) === 0;
    });
    // The column scrolls alone: the wheel over it goes down its cards, and the board stays where it is.
    const first = page.locator("g.card", { hasText: "Carte 1" }).first();
    const box = await first.boundingBox();
    await page.mouse.move((box?.x ?? 0) + 40, (box?.y ?? 0) + 20);
    // It scrolls as a page does, by the distance the wheel turned (S354): a card further down goes up by as much.
    const third = page.locator("g.card", { hasText: "Carte 3" }).first();
    const topOf = async () => Math.round((await third.boundingBox())?.y ?? 0);
    const rest = await topOf();
    await page.mouse.wheel(0, 120);
    await until("the wheel scrolled the column by its turn", async () => (await topOf()) === rest - 120);
    // While it scrolls, its cards answer no pointer: what passes under it is not pointed at.
    expect(await page.locator(".is-wheeling").count()).toBe(1);
    expect(await page.evaluate(() => document.querySelector(".canvas-scroll")?.scrollTop)).toBe(0);
    await until(
      "at rest, the cards answer again",
      async () => (await page.locator(".is-wheeling").count()) === 0,
    );
    // The card at the head of the window is cut by it, not put away whole.
    expect(await page.locator("g.card[data-cut]").count()).toBeGreaterThan(0);
    await page.mouse.wheel(0, -120);
    await until("and back", async () => (await above.count()) === 0 && (await topOf()) === rest);
    // By the keyboard, the arrow goes on under the last card in view: the column follows the card chosen.
    // The cards drawn whole, from the top: one cut by the window is not wholly in view.
    const drawn = () =>
      page.locator("g.card").evaluateAll((all) =>
        all
          .filter((g) => g.textContent?.includes("Carte") && !g.hasAttribute("data-cut"))
          .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
          .map((g) => g.getAttribute("data-id") ?? ""),
      );
    const todo = async () =>
      ((await workspace()).boards.find((b) => b.id === "longue")?.elements ?? [])
        .filter((e) => e.lane === "todo")
        .map((e) => e.id);
    const holds = () =>
      page.evaluate(() => {
        const at = document.activeElement as HTMLElement | null;
        return at?.dataset.cut === undefined ? at?.dataset.id : undefined;
      });
    const last = (await drawn()).at(-1) ?? "";
    await card(last).click();
    await page.keyboard.press("ArrowDown");
    const order = await todo();
    await until(
      "the next card is drawn whole and holds the keyboard",
      async () => (await holds()) === order[order.indexOf(last) + 1],
    );
    // A page further, then to the ends of the column (T284): the card reached is drawn whole, and holds the keyboard.
    await page.keyboard.press("PageDown");
    await until("a page further", async () => order.indexOf((await holds()) ?? "") > order.indexOf(last) + 2);
    await page.keyboard.press("End");
    await until("the last card of the column", async () => (await holds()) === order.at(-1));
    expect(await below.count()).toBe(0);
    await page.keyboard.press("Home");
    await until("the first one", async () => (await holds()) === order[0]);
    expect(await page.locator(".unseen-chip.is-above").count()).toBe(0);
    await card(last).click();
    await page.keyboard.press("ArrowDown");
    await until("back under the window", async () => (await holds()) === order[order.indexOf(last) + 1]);
    await page.keyboard.press("Escape");
    // A card moved under the window by the keyboard stays in sight: its column follows it.
    const edge = (await drawn()).at(-1) ?? "";
    const placeOf = async (id: string) =>
      ((await workspace()).boards.find((b) => b.id === "longue")?.elements ?? [])
        .filter((e) => e.lane === "todo")
        .findIndex((e) => e.id === id);
    const before = await placeOf(edge);
    await card(edge).click();
    await page.keyboard.press("Shift+ArrowDown");
    await until("moved one down", async () => (await placeOf(edge)) === before + 1);
    await page.waitForTimeout(300);
    await card(edge).waitFor();
    await page.keyboard.press("Escape");
    // A card found far down the column is brought into view and lit, the search still open.
    const inView = await drawn();
    await page.keyboard.press("/");
    await page.keyboard.type("Carte 20");
    await until("the hit is drawn and lit", async () => {
      const lit = await page
        .locator("g.card.is-pointed")
        .evaluateAll((all) => all.map((g) => g.getAttribute("data-id")));
      return lit.length === 1 && !inView.includes(lit[0] ?? "");
    });
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    // A card Claude puts in the focus, far down the column, comes into view.
    const far = (await workspace()).boards.find((b) => b.id === "longue")?.elements.at(-1)?.id ?? "";
    expect(await card(far).count()).toBe(0);
    await agent(`focus ${far} --why "Celle-ci"`, "longue");
    await card(far).waitFor();
    await agent("focus", "longue");
    await page.locator(".board-picker select").selectOption("commande");
    await card("R1").waitFor();
    await agent("board rm longue");
    // A board whose lanes are not columns counts nothing, however tall: a plan sorts into four corners.
    const many = Array.from({ length: 30 }, (_, i) => `add item "Idée ${i + 1}" --lane quick`).join("\n");
    await agent(`board new "Haut" --format impact-effort --id haut\n${many}`);
    await page.locator(".board-picker select").selectOption("haut");
    await page.locator("g.card").first().waitFor();
    await page.waitForTimeout(200);
    expect(await page.locator(".unseen-chip").count()).toBe(0);
    await page.locator(".board-picker select").selectOption("commande");
    await card("R1").waitFor();
    await agent("board rm haut");
    await until("no count left", async () => (await page.locator(".unseen-chip").count()) === 0);
  });

  test("a card of a grid is sent to the top of its cell or to its foot, by a key and by its ⋯ (S355)", async () => {
    await agent(
      'board new "Grille" --format impact-effort --id grille\nadd item "Un" --lane quick\nadd item "Deux" --lane quick\nadd item "Trois" --lane quick',
    );
    await page.locator(".board-picker select").selectOption("grille");
    const cards = async () => (await workspace()).boards.find((b) => b.id === "grille")?.elements ?? [];
    const order = async () => (await cards()).map((el) => el.label).join(" ");
    const third = (await cards()).find((el) => el.label === "Trois")?.id ?? "";
    await card(third).waitFor();
    // Shift and an arrow go to another cell: Shift and Home or End order the cards of this one.
    await card(third).focus();
    await page.keyboard.press("Shift+Home");
    await until("the card is first of its cell", async () => (await order()) === "Trois Un Deux");
    await until("it keeps the keyboard", () =>
      page.evaluate((id) => document.activeElement?.getAttribute("data-id") === id, third),
    );
    // The page reads the board it has painted: the next key waits for the move to be drawn.
    await page.waitForTimeout(300);
    await page.keyboard.press("Shift+End");
    await until("then last", async () => (await order()) === "Un Deux Trois");
    // Under ⋯, only the end the card is not at is offered.
    await card(third).click();
    await page.locator(".card-tools .card-more summary").click();
    const items = page.locator(".card-tools .card-more .menu-items button");
    expect(await items.allTextContents()).not.toContain("Send to bottom");
    expect(await items.filter({ hasText: "Send to top" }).getAttribute("title")).toBe(
      "Send to top (Shift + Home)",
    );
    await items.filter({ hasText: "Send to top" }).click();
    await until("sent to the top by the list", async () => (await order()) === "Trois Un Deux");
    await until("the card sent has the keyboard", () =>
      page.evaluate((id) => document.activeElement?.getAttribute("data-id") === id, third),
    );
    // Escape closes the list under ⋯ first, the keyboard back on ⋯, the card still chosen (IX10).
    const more = page.locator(".card-tools .card-more");
    await more.locator("summary").click();
    await more.locator(".menu-items button").first().focus();
    await page.keyboard.press("Escape");
    await until("the list closed", async () => !(await more.evaluate((d) => (d as HTMLDetailsElement).open)));
    expect(await page.evaluate(() => document.activeElement?.closest(".card-more") !== null)).toBe(true);
    expect(await card(third).getAttribute("class")).toContain("is-selected");
    await page.keyboard.press("Escape");
    await page.locator(".board-picker select").selectOption("commande");
    await card("R1").waitFor();
    await agent("board rm grille");
  });

  test("a card added has the keyboard, in view wherever it lands; taken back, the keyboard stays on the board (S353)", async () => {
    const adds = Array.from({ length: 24 }, (_, i) => `add task "Carte ${i + 1}" --lane todo`).join("\n");
    await agent(`board new "Ajouts" --format kanban --id ajouts\n${adds}`);
    await page.locator(".board-picker select").selectOption("ajouts");
    await page.locator(".unseen-chip.is-below").waitFor();
    const holds = () =>
      page.evaluate(() => {
        const at = document.activeElement as HTMLElement | null;
        return at?.dataset.id ?? at?.tagName ?? "";
      });
    const inSight = (id: string) =>
      card(id).evaluate((g) => {
        const box = g.getBoundingClientRect();
        const frame = document.querySelector(".canvas-scroll")?.getBoundingClientRect();
        return (
          !g.hasAttribute("data-cut") && !!frame && box.top >= frame.top && box.bottom <= frame.bottom + 1
        );
      });
    const last = async () =>
      ((await workspace()).boards.find((b) => b.id === "ajouts")?.elements ?? []).at(-1)?.id ?? "";
    // From the palette, the card lands at the foot of the first column, under its window: the column comes to it.
    await paletteType("Task").click();
    await typeInEditor("Tout en bas");
    await until("the card added is the last", async () => {
      const id = await last();
      return (
        id !== "" &&
        (await card(id).count()) === 1 &&
        (await card(id).textContent())?.includes("Tout en bas") === true
      );
    });
    const added = await last();
    await until("it holds the keyboard", async () => (await holds()) === added);
    await until("and is in sight, whole", () => inSight(added));
    // Taken back, the card is gone: the keyboard is on another card, not on the page.
    await page.keyboard.press("Control+z");
    await card(added).waitFor({ state: "detached" });
    await until("the keyboard is on a card", async () => /^T\d+$/.test(await holds()));
    // Removed by Claude under the keyboard, a card leaves it on the board too.
    const under = await holds();
    await agent(`rm ${under}`, "ajouts");
    await card(under).waitFor({ state: "detached" });
    await until("the keyboard is on another card", async () => /^T\d+$/.test(await holds()));
    expect(await holds()).not.toBe(under);
    // Scrolled out of its column by the wheel, the card that holds the keyboard is not gone: no other card takes
    // it, which would bring the column back to that one.
    const kept = await holds();
    const box = await card(kept).boundingBox();
    await page.mouse.move((box?.x ?? 0) + 20, (box?.y ?? 0) + 20);
    // The column stands at its foot, the card at the head of its window: the wheel turned back puts it under.
    await page.mouse.wheel(0, -3000);
    await card(kept).waitFor({ state: "detached" });
    await page.waitForTimeout(400);
    expect(await card(kept).count()).toBe(0);
    expect(await holds()).toBe("BODY");
    await page.locator(".board-picker select").selectOption("commande");
    await card("R1").waitFor();
    await agent("board rm ajouts");
  });

  test("several cards are chosen by Shift and a click, or X; done and removed together, one Undo takes it back (S333)", async () => {
    const [a, b, c] = await agent(
      'board new "Plusieurs" --format kanban --id plusieurs\nadd task "Un" --lane todo\nadd task "Deux" --lane todo\nadd task "Trois" --lane todo',
    );
    await page.locator(".board-picker select").selectOption("plusieurs");
    const bar = page.locator(".chosen-bar");
    const has = (id: string, name: string) => card(id).evaluate((g, cls) => g.classList.contains(cls), name);
    const elements = async () => (await workspace()).boards.find((x) => x.id === "plusieurs")?.elements ?? [];
    const lanes = async () =>
      (await elements())
        .map((e) => `${e.id}:${e.lane}`)
        .sort()
        .join();
    // One card chosen is no choice of several: no bar.
    await card(a).click();
    expect(await bar.isHidden()).toBe(true);
    // Shift and a click adds a card; the first stays the one chosen, and nothing is carried.
    await card(b).click({ modifiers: ["Shift"] });
    await until("two chosen", async () => (await has(b, "is-also")) && (await has(a, "is-selected")));
    expect(await bar.textContent()).toContain(`2 cards chosen — ${a}, ${b}`);
    // By the keyboard alone: X keeps the card chosen, and the arrow goes on to the next, chosen in turn.
    await card(c).click();
    await bar.waitFor({ state: "hidden" });
    await card(a).click();
    await page.keyboard.press("x");
    await page.keyboard.press("ArrowDown");
    await until("kept and next", async () =>
      ((await bar.textContent()) ?? "").includes(`2 cards chosen — ${a}, ${b}`),
    );
    await page.keyboard.press("x");
    await page.keyboard.press("ArrowDown");
    await until("three chosen", async () => ((await bar.textContent()) ?? "").includes("3 cards chosen"));
    // A letter typed in a field is the field's: nothing is done to the cards.
    await page.getByPlaceholder("A word for Claude (optional)").focus();
    await page.keyboard.press("d");
    expect(await lanes()).toBe(`${a}:todo,${b}:todo,${c}:todo`);
    await page.getByPlaceholder("A word for Claude (optional)").fill("");
    await card(a).click();
    await card(b).click({ modifiers: ["Shift"] });
    await until("two again", async () => ((await bar.textContent()) ?? "").includes("2 cards chosen"));
    await shot("73-several-chosen");
    // A label written in the bar is given to them all, several by commas; one Undo takes it off both.
    const worn = async (id: string) => ((await elements()).find((e) => e.id === id)?.labels ?? []).join();
    const toAll = bar.getByRole("textbox", { name: "Add a label to the 2 cards chosen" });
    await toAll.fill("type:lot, ui");
    await toAll.press("Enter");
    await until(
      "both labelled",
      async () => (await worn(a)) === "type:lot,ui" && (await worn(b)) === "type:lot,ui",
    );
    await until("the field emptied", async () => (await toAll.inputValue()) === "");
    expect(await bar.isVisible()).toBe(true);
    await page.locator("button", { hasText: "Undo" }).first().click();
    await until("both unlabelled by one undo", async () => (await worn(a)) === "" && (await worn(b)) === "");
    // The keys typed in the field are the field's: a d or a Backspace there does nothing to the cards.
    await toAll.click();
    await page.keyboard.type("dx");
    await page.keyboard.press("Backspace");
    expect(await toAll.inputValue()).toBe("d");
    expect(await lanes()).toBe(`${a}:todo,${b}:todo,${c}:todo`);
    // Escape empties the field, then leaves it for the card: the choice stays.
    await page.keyboard.press("Escape");
    expect(await toAll.inputValue()).toBe("");
    await page.keyboard.press("Escape");
    await until("the keyboard back on a card", () =>
      page.evaluate(() => document.activeElement?.classList.contains("card") ?? false),
    );
    expect(await bar.isVisible()).toBe(true);
    await card(a).focus();
    // The menu of the bar moves them all to a column, in their order; one Undo brings both back.
    const toLane = bar.getByRole("combobox", { name: "Move the 2 cards chosen to a column or a board" });
    await toLane.selectOption({ label: "Doing" });
    await until("both moved", async () => (await lanes()) === `${a}:doing,${b}:doing,${c}:todo`);
    expect(await toLane.inputValue()).toBe("");
    expect(await bar.isVisible()).toBe(true);
    await page.locator("button", { hasText: "Undo" }).first().click();
    await until("both back by one undo", async () => (await lanes()) === `${a}:todo,${b}:todo,${c}:todo`);
    await card(a).focus();
    // D marks them all done: on a kanban they go to the last column; one Undo brings both back.
    await page.keyboard.press("d");
    await until("both done", async () => (await lanes()) === `${a}:done,${b}:done,${c}:todo`);
    await page.locator("button", { hasText: "Undo" }).first().click();
    await until("both back by one undo", async () => (await lanes()) === `${a}:todo,${b}:todo,${c}:todo`);
    // The bar removes them all; one Undo brings both back.
    await card(a).click();
    await card(b).click({ modifiers: ["Shift"] });
    await bar.locator("button", { hasText: "Remove" }).click();
    await until("both removed", async () => (await elements()).map((e) => e.id).join() === c);
    await bar.waitFor({ state: "hidden" });
    await page.locator("button", { hasText: "Undo" }).first().click();
    await until("both back", async () => (await elements()).length === 3);
    // Choosing a card alone lets the others go.
    await card(a).click();
    await card(b).click({ modifiers: ["Shift"] });
    await bar.waitFor({ state: "visible" });
    await card(c).click();
    await bar.waitFor({ state: "hidden" });
    expect(await has(b, "is-also")).toBe(false);
    await page.keyboard.press("Escape");
    await page.locator(".board-picker select").selectOption("commande");
    await card("R1").waitFor();
    await agent("board rm plusieurs");
  });

  test("F puts every card chosen in the focus, and takes them all out again (T340)", async () => {
    const [a, b, c] = await agent(
      'board new "Viser à plusieurs" --format kanban --id viser-plusieurs\nadd task "Un" --lane todo\nadd task "Deux" --lane todo\nadd task "Trois" --lane todo',
    );
    await page.locator(".board-picker select").selectOption("viser-plusieurs");
    const focus = async () =>
      (await workspace()).boards.find((x) => x.id === "viser-plusieurs")?.focus?.ids.join() ?? "";
    await card(a).click();
    await card(b).click({ modifiers: ["Shift"] });
    await page.locator(".chosen-bar").waitFor({ state: "visible" });
    await page.keyboard.press("f");
    await until("both chosen in focus", async () => (await focus()) === `${a},${b}`);
    // The page acts on the focus it shows: F again once it shows it.
    const lit = (id: string) => card(id).evaluate((g) => g.classList.contains("is-focus"));
    await until("the page shows both", async () => (await lit(a)) && (await lit(b)));
    await page.keyboard.press("f");
    await until("both out again", async () => (await focus()) === "");
    // One of them in the focus already: F adds the others, and keeps it.
    await agent(`focus ${b} --board viser-plusieurs`);
    await until("Claude's focus", async () => (await focus()) === b && (await lit(b)));
    await card(b).click();
    await card(c).click({ modifiers: ["Shift"] });
    await page.keyboard.press("f");
    await until("the one missing added", async () => (await focus()) === `${b},${c}`);
    await page.locator(".board-picker select").selectOption("commande");
    await card("R1").waitFor();
    await agent("board rm viser-plusieurs");
  });

  test("with several cards chosen, Detail shows the one chosen first (T342)", async () => {
    const [a, b] = await agent(
      'board new "Lire à plusieurs" --format kanban --id lire-plusieurs\nadd task "Un" --lane todo\nadd task "Deux" --lane todo',
    );
    await page.locator(".board-picker select").selectOption("lire-plusieurs");
    const name = () => page.locator(".card-panel .card-panel-name").textContent();
    await card(a).click();
    await page.keyboard.press("p");
    await page.keyboard.press("d");
    await until("Detail reads the card", async () => (await name()) === "Un");
    // X keeps it chosen; the arrow chooses the next one too, and the keyboard is on it.
    await page.keyboard.press("x");
    await page.keyboard.press("ArrowDown");
    await until("two chosen", async () =>
      ((await page.locator(".chosen-bar").textContent()) ?? "").includes(`2 cards chosen — ${a}, ${b}`),
    );
    await until("the page shows both chosen", () => card(a).evaluate((g) => g.classList.contains("is-also")));
    expect(await name()).toBe("Un");
    // The detail asked of another of them is read: I on the card under the keyboard.
    await page.keyboard.press("i");
    await until("Detail reads the card asked for", async () => (await name()) === "Deux");
    // Alone again, the card chosen is the one read.
    await card(b).click();
    await until("Detail follows the one chosen", async () => (await name()) === "Deux");
    await page.locator(".board-picker select").selectOption("commande");
    await card("R1").waitFor();
    await agent("board rm lire-plusieurs");
  });

  test("one of the cards chosen, carried to another column, takes them all; one Undo brings them back (T341)", async () => {
    const [a, b, c, d] = await agent(
      'board new "Glisser à plusieurs" --format kanban --id glisser-plusieurs\nadd task "Un" --lane todo\nadd task "Deux" --lane todo\nadd task "Trois" --lane todo\nadd task "Ailleurs" --lane doing',
    );
    await page.locator(".board-picker select").selectOption("glisser-plusieurs");
    const lanes = async () =>
      ((await workspace()).boards.find((x) => x.id === "glisser-plusieurs")?.elements ?? [])
        .map((e) => `${e.id}:${e.lane}`)
        .sort()
        .join();
    await card(a).click();
    await card(c).click({ modifiers: ["Shift"] });
    await page.locator(".chosen-bar").waitFor({ state: "visible" });
    const doing = await centre(d);
    await dragTo(c, doing.x, doing.y + 120);
    await until(
      "both chosen in Doing",
      async () => (await lanes()) === `${a}:doing,${b}:todo,${c}:doing,${d}:doing`,
    );
    // Still chosen, both: carried, they stay a choice of several.
    await page.locator(".chosen-bar", { hasText: "2 cards chosen" }).waitFor();
    await page.locator("button", { hasText: "Undo" }).first().click();
    await until(
      "one Undo brings both back",
      async () => (await lanes()) === `${a}:todo,${b}:todo,${c}:todo,${d}:doing`,
    );
    // Carried along its own column, a card chosen is put in its place alone.
    await page.locator(".chosen-bar", { hasText: "2 cards chosen" }).waitFor();
    // The page draws the Undo after the model has it: wait for the card back in To do, its column (T595).
    await until("the card back in To do on the page", async () => {
      const [back, stayed] = [await card(a).boundingBox(), await card(b).boundingBox()];
      return back !== null && stayed !== null && Math.abs(back.x - stayed.x) < stayed.width / 2;
    });
    const top = await settled(a);
    console.log("T595 top", JSON.stringify(top), JSON.stringify(await card(c).boundingBox()));
    await dragTo(c, top.x + top.width / 2, top.y + 4);
    const todo = async () =>
      ((await workspace()).boards.find((x) => x.id === "glisser-plusieurs")?.elements ?? [])
        .filter((e) => e.lane === "todo")
        .map((e) => e.id)
        .join();
    console.log("T595 drop", await lanes(), await todo());
    await until("the card first in its column, alone", async () => (await todo()) === `${c},${a},${b}`);
    // A card chosen, only clicked, is chosen alone: the others let go.
    await settled(a);
    await card(a).click();
    await page.locator(".chosen-bar").waitFor({ state: "hidden" });
    await page.locator(".board-picker select").selectOption("commande");
    await card("R1").waitFor();
    await agent("board rm glisser-plusieurs");
  });

  test("M opens the menu that moves the cards chosen to a column; alone, a card has no such menu (T339)", async () => {
    const [a, b] = await agent(
      'board new "Menu à plusieurs" --format kanban --id menu-plusieurs\nadd task "Un" --lane todo\nadd task "Deux" --lane todo',
    );
    await page.locator(".board-picker select").selectOption("menu-plusieurs");
    const onMenu = () =>
      page.evaluate(() => document.activeElement?.classList.contains("chosen-lane") ?? false);
    await card(a).click();
    await page.keyboard.press("m");
    expect(await onMenu()).toBe(false);
    await card(b).click({ modifiers: ["Shift"] });
    await page.locator(".chosen-bar").waitFor({ state: "visible" });
    await card(b).focus();
    await page.keyboard.press("m");
    await until("the keyboard on the menu", onMenu);
    await page.keyboard.press("Escape");
    await page.locator(".board-picker select").selectOption("commande");
    await card("R1").waitFor();
    await agent("board rm menu-plusieurs");
  });

  test("Ctrl+A chooses the whole column of the card; Shift+Space every card from the one chosen to this one (T339)", async () => {
    const [a, b, c, d] = await agent(
      'board new "Choix au clavier" --format kanban --id choix-clavier\nadd task "Un" --lane todo\nadd task "Deux" --lane todo\nadd task "Trois" --lane todo\nadd task "Quatre" --lane todo\nadd task "Ailleurs" --lane doing',
    );
    await page.locator(".board-picker select").selectOption("choix-clavier");
    const bar = page.locator(".chosen-bar");
    await card(b).focus();
    await page.keyboard.press("Control+a");
    await until("the column chosen", async () =>
      ((await bar.textContent()) ?? "").includes("4 cards chosen"),
    );
    // Once more, the column all chosen: every card of the board (T354).
    await page.keyboard.press("Control+a");
    await until("the board chosen", async () => ((await bar.textContent()) ?? "").includes("5 cards chosen"));
    await page.keyboard.press("Escape");
    await bar.waitFor({ state: "hidden" });
    // C then A chooses the column too, as Ctrl+A (T353).
    await card(b).focus();
    await page.keyboard.press("c");
    await page.keyboard.press("a");
    await until("the column chosen by C then A", async () =>
      ((await bar.textContent()) ?? "").includes("4 cards chosen"),
    );
    await page.keyboard.press("Escape");
    await bar.waitFor({ state: "hidden" });
    // By the keyboard alone: the card chosen follows the arrows, Shift+Space counts from where it was chosen.
    await card(a).focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Shift+Space");
    await until("from the one chosen to this one", async () =>
      ((await bar.textContent()) ?? "").includes(`3 cards chosen — ${a}, ${b}, ${c}`),
    );
    expect(await card(d).evaluate((g) => g.classList.contains("is-also"))).toBe(false);
    // Nearer the anchor, Shift+Space makes the range smaller.
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Shift+Space");
    await until("a smaller range", async () =>
      ((await bar.textContent()) ?? "").includes(`2 cards chosen — ${a}, ${b}`),
    );
    await page.keyboard.press("Escape");
    await page.locator(".board-picker select").selectOption("commande");
    await card("R1").waitFor();
    await agent("board rm choix-clavier");
  });

  test("G then a digit takes the keyboard to that column; the digit alone stays a tab (T339)", async () => {
    const [a, , c] = await agent(
      'board new "Colonnes" --format kanban --id colonnes\nadd task "Un" --lane todo\nadd task "Deux" --lane doing\nadd task "Trois" --lane done',
    );
    await page.locator(".board-picker select").selectOption("colonnes");
    await card(c).waitFor();
    const on = () => page.evaluate(() => document.activeElement?.closest("g.card")?.getAttribute("data-id"));
    const tab = () => page.locator('.tabs [role="tab"][aria-selected="true"]').getAttribute("id");
    const before = await tab();
    await card(a).focus();
    await page.keyboard.press("g");
    await page.keyboard.press("3");
    await until("on the first card of the third column", async () => (await on()) === c);
    expect(await tab()).toBe(before);
    await page.keyboard.press("g");
    await page.keyboard.press("1");
    await until("back on the first column", async () => (await on()) === a);
    await page.locator(".board-picker select").selectOption("commande");
    await card("R1").waitFor();
    await agent("board rm colonnes");
  });

  test("O follows the links of a card, either way and round; Shift+O comes back to it (T339)", async () => {
    const [a, b, c] = await agent(
      'board new "Suivre" --format kanban --id suivre\nadd task "Un" --lane todo\nadd task "Deux" --lane doing\nadd task "Trois" --lane done',
    );
    await agent(`link ${a} ${b} --board suivre\nlink ${c} ${a} --board suivre`);
    await page.locator(".board-picker select").selectOption("suivre");
    await card(c).waitFor();
    const on = () => page.evaluate(() => document.activeElement?.closest("g.card")?.getAttribute("data-id"));
    await card(a).focus();
    await page.keyboard.press("o");
    await until("on the card it points at", async () => (await on()) === b);
    await page.keyboard.press("o");
    await until("on the card that points at it", async () => (await on()) === c);
    await page.keyboard.press("o");
    await until("round again", async () => (await on()) === b);
    await page.keyboard.press("Shift+O");
    await until("back where it started", async () => (await on()) === a);
    await page.locator(".board-picker select").selectOption("commande");
    await card("R1").waitFor();
    await agent("board rm suivre");
  });

  test("R on a card opens the answer to its note; Shift+R resolves it (T339)", async () => {
    const [a] = await agent('board new "Répondre" --format kanban --id repondre\nadd task "Un" --lane todo');
    const [note] = await agent(`note "Qui s'en charge ?" --on ${a}`, "repondre");
    await page.locator(".board-picker select").selectOption("repondre");
    await card(a).waitFor();
    await card(a).focus();
    await page.keyboard.press("r");
    await until("the keyboard in the answer", async () =>
      page.evaluate((n) => document.activeElement?.getAttribute("name") === `reply-${n}`, note),
    );
    expect(await page.locator("#tab-notes").getAttribute("aria-selected")).toBe("true");
    await card(a).focus();
    await page.keyboard.press("Shift+R");
    await until(
      "the note resolved",
      async () => (await page.locator(`li[data-resolved="${note}"]`).count()) === 1,
    );
    // What the reader did is read: the tests that follow count from nothing unread.
    await agent("pass", "repondre");
    await page.locator("#tab-session").click();
    await page.locator(".board-picker select").selectOption("commande");
    await card("R1").waitFor();
    await agent("board rm repondre");
  });

  test("on a thread's line, ↓ and ↑ go from thread to thread, R answers, Shift+R resolves, Escape gives the card (S521)", async () => {
    const [a, b] = await agent(
      'board new "Fils" --format kanban --id fils-s521\nadd task "Un" --lane todo\nadd task "Deux" --lane todo',
    );
    const [first] = await agent(`note "Qui ?" --on ${a}`, "fils-s521");
    const [second] = await agent(`note "Quand ?" --on ${b}`, "fils-s521");
    const named = (n: string) => page.evaluate((x) => document.activeElement?.getAttribute("name") === x, n);
    const lineOf = (id: string) => page.locator(`li#thread-${id} button.thread-line`);
    const at = (id: string) =>
      page.evaluate((x) => document.activeElement?.closest("li.thread")?.id === `thread-${x}`, id);
    try {
      await page.locator(".board-picker select").selectOption("fils-s521");
      await card(a).waitFor();
      await page.locator("#tab-notes").click();
      await lineOf(first ?? "").focus();
      await page.keyboard.press("ArrowDown");
      await until("on the next thread", () => at(second ?? ""));
      await page.keyboard.press("ArrowUp");
      await until("back on the first", () => at(first ?? ""));
      // R: the thread opens, the keyboard in its answer.
      await page.keyboard.press("r");
      await until("in the answer", () => named(`reply-${first}`));
      // Escape from a line: its card chosen, with the keyboard.
      await lineOf(second ?? "").focus();
      await page.keyboard.press("Escape");
      await until("the card has the keyboard", async () =>
        page.evaluate((x) => document.activeElement?.closest("g.card")?.getAttribute("data-id") === x, b),
      );
      await until(
        "the card chosen",
        async () => (await page.locator(`g.card.is-selected[data-id="${b}"]`).count()) === 1,
      );
      // Shift+R on a folded line: resolved, the keyboard on to the next line; held, it resolves one thread only.
      await lineOf(first ?? "").focus();
      await page.keyboard.down("Shift");
      await page.keyboard.down("R");
      await page.keyboard.down("R");
      await page.keyboard.up("R");
      await page.keyboard.up("Shift");
      await until("resolved", async () => (await page.locator(`li[data-resolved="${first}"]`).count()) === 1);
      await until("on the next line", () => at(second ?? ""));
      expect(await page.locator(`li[data-thread="${second}"]`).count()).toBe(1);
      // Alt+Enter in an answer: answered and resolved, as said, with no line break added (T658).
      await page.keyboard.press("r");
      await until("in the second answer", () => named(`reply-${second}`));
      await page.keyboard.type("Demain");
      await page.keyboard.press("Alt+Enter");
      await until(
        "answered and resolved",
        async () => (await page.locator(`li[data-resolved="${second}"]`).count()) === 1,
      );
      const texts = ((await workspace()).boards.find((x) => x.id === "fils-s521")?.notes ?? []).map(
        (n) => n.text,
      );
      expect(texts).toContain("Demain");
    } finally {
      await agent("pass", "fils-s521");
      await page.locator("#tab-session").click();
      await page.locator(".board-picker select").selectOption("commande");
      await card("R1").waitFor();
      await agent("board rm fils-s521");
    }
  });

  test("a thread's keys from its card's title, Reply or Resolve too; Alt+Enter said on Resolve and in the answer (S531, T706)", async () => {
    const [a, b, c] = await agent(
      'board new "Fils au clavier" --format kanban --id fils-s531\nadd task "Un" --lane todo\nadd task "Deux" --lane todo\nadd task "Trois" --lane todo',
    );
    const [first] = await agent(`note "Qui ?" --on ${a}`, "fils-s531");
    const [second] = await agent(`note "Quand ?" --on ${b}`, "fils-s531");
    const [third] = await agent(`note "Où ?" --on ${c}`, "fils-s531");
    const named = (n: string) => page.evaluate((x) => document.activeElement?.getAttribute("name") === x, n);
    const at = (id: string) =>
      page.evaluate((x) => document.activeElement?.closest("li.thread")?.id === `thread-${x}`, id);
    const open = (id: string) => page.locator(`li#thread-${id}`);
    try {
      await page.locator(".board-picker select").selectOption("fils-s531");
      await card(a).waitFor();
      await page.locator("#tab-notes").click();
      await openThread(first ?? "");
      const title = open(first ?? "").locator("button.thread-on");
      await title.waitFor();

      // On the card's title while Claude writes: drawn again, the keyboard stays on it (T711).
      const keyed = () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.focus);
      await title.focus();
      await agent(`note "Et qui d'autre ?" --on ${c}`, "fils-s531");
      await page.locator(".notes .thread-line", { hasText: "Et qui d'autre" }).waitFor({ state: "attached" });
      expect(await keyed()).toBe(`thread-on-${first}`);

      // From the card's title, as from the line: ↓ to the next thread, R into the answer.
      await title.focus();
      await page.keyboard.press("ArrowDown");
      await until("on the next thread", () => at(second ?? ""));
      await title.focus();
      await page.keyboard.press("r");
      await until("in the answer", () => named(`reply-${first}`));

      // The answer and Resolve say Alt+Enter, the placeholder whole in the answer.
      const field = page.locator(`textarea[name="reply-${first}"]`);
      const resolve = open(first ?? "").locator("button.thread-resolve");
      expect(await field.getAttribute("placeholder")).toMatch(/^Reply… (⌥↵|Alt \+ ↵) resolves$/);
      expect(await resolve.getAttribute("title")).toMatch(/^Resolve — (⌥↵|Alt \+ ↵) in the reply$/);
      expect(await field.getAttribute("aria-keyshortcuts")).toBe("Alt+Enter");
      // Read whole at any width of the panel: the field grows with its words, the placeholder's too.
      expect(
        await field.evaluate(
          (f: HTMLTextAreaElement) => f.scrollHeight <= f.clientHeight + 2 && f.scrollWidth <= f.clientWidth,
        ),
      ).toBe(true);
      // The tab's foot says the keys of a thread.
      expect(await page.locator(".notes .notes-keys").textContent()).toContain("resolve");

      // From Resolve: Shift+R resolves, the keyboard on to the next line.
      await resolve.focus();
      // Claude writes meanwhile: the tab is drawn again, the keyboard stays on Resolve (T711).
      await agent(`note "Et pourquoi ?" --on ${c}`, "fils-s531");
      await page.locator(".notes .thread-line", { hasText: "Et pourquoi" }).waitFor({ state: "attached" });
      expect(await keyed()).toBe(`thread-resolve-${first}`);
      await page.keyboard.press("Shift+R");
      await until("resolved", async () => (await page.locator(`li[data-resolved="${first}"]`).count()) === 1);
      await until("on the next line", async () => (await at(second ?? "")) || (await at(third ?? "")));

      // On Reply while Claude closes the thread being answered, then opens it again: the keyboard stays on it.
      // The companion not told the human writes there (T449), as in T448, Claude's resolve goes through.
      await page.route("**/api/writing", (route) => route.fulfill({ json: { ok: true } }));
      await openThread(second ?? "");
      await page.locator(`textarea[name="reply-${second}"]`).fill("Bientôt");
      await open(second ?? "")
        .locator(`[data-focus="thread-reply-${second}"]`)
        .focus();
      await agent(`resolve ${second}`, "fils-s531");
      await page.locator(`li.thread.is-held[data-resolved="${second}"]`).waitFor();
      expect(await keyed()).toBe(`thread-reply-${second}`);
      await agent(`unresolve ${second}`, "fils-s531");
      await page.locator(`li.thread[data-thread="${second}"]`).waitFor();
      expect(await keyed()).toBe(`thread-reply-${second}`);
      // No two elements of the tab share a key: the keyboard never lands on another thread's button.
      expect(
        await page.evaluate(() => {
          const keys = [...document.querySelectorAll<HTMLElement>(".notes [data-focus]")].map(
            (el) => el.dataset.focus,
          );
          return keys.length === new Set(keys).size;
        }),
      ).toBe(true);
      await page.locator(`textarea[name="reply-${second}"]`).fill("");
      await page.unroute("**/api/writing");

      // Shift+R from a card's title: resolved, the keyboard on to the next line, not to its title in the
      // resolved list (T711).
      await openThread(third ?? "");
      await open(third ?? "")
        .locator("button.thread-on")
        .focus();
      await page.keyboard.press("Shift+R");
      await until(
        "resolved from its title",
        async () => (await page.locator(`li[data-resolved="${third}"]`).count()) === 1,
      );
      await until("on another thread's line", async () => {
        const key = (await keyed()) ?? "";
        return key.startsWith("thread-line-") && key !== `thread-line-${third}`;
      });

      // A card's sheet has none of these keys: its answer says none, nor its foot.
      await card(b).focus();
      await page.keyboard.press("v");
      const inSheet = page.locator(`.card-sheet textarea[name="reply-${second}"]`);
      await inSheet.waitFor();
      expect(await inSheet.getAttribute("placeholder")).toBe("Reply…");
      expect(await inSheet.getAttribute("aria-keyshortcuts")).toBeNull();
      expect(await page.locator(".card-sheet .notes-keys").count()).toBe(0);
      await page.keyboard.press("Escape");
    } finally {
      await page.unroute("**/api/writing").catch(() => undefined);
      await agent("pass", "fils-s531");
      await page.locator("#tab-session").click();
      await page.locator(".board-picker select").selectOption("commande");
      await card("R1").waitFor();
      await agent("board rm fils-s531");
    }
  });

  test("the cards chosen go to another board under their ids, whole (T331)", async () => {
    await agent('board new "Rangées" --format kanban --id rangees-t331');
    const [a, b, c] = await agent(
      'board new "Au travail" --format kanban --id travail-t331\nadd task "Un" --lane done --alias un\nadd task "Deux" --lane done --alias deux\nadd task "Trois"\nlink @un @deux',
    );
    await page.locator(".board-picker select").selectOption("travail-t331");
    const ids = async (board: string) =>
      ((await workspace()).boards.find((x) => x.id === board)?.elements ?? []).map((e) => e.id).join();
    const bar = page.locator(".chosen-bar");
    await card(a).click();
    await card(b).click({ modifiers: ["Shift"] });
    const menu = bar.getByRole("combobox", { name: "Move the 2 cards chosen to a column or a board" });
    // A copy first (T398): the cards stay, chosen, and the other board takes new ones, linked as they are.
    await menu.selectOption("copy:rangees-t331");
    await until("copied to the other board", async () => (await ids("rangees-t331")).split(",").length === 2);
    const copies = await ids("rangees-t331");
    expect(copies.split(",")).not.toContain(a);
    expect(await ids("travail-t331")).toBe(`${a},${b},${c}`);
    expect((await workspace()).boards.find((x) => x.id === "rangees-t331")?.edges).toHaveLength(1);
    await menu.selectOption("board:rangees-t331");
    await until("gone to the other board", async () => (await ids("rangees-t331")) === `${copies},${a},${b}`);
    expect(await ids("travail-t331")).toBe(c);
    await bar.waitFor({ state: "hidden" });
    await page.locator(".board-picker select").selectOption("commande");
    await card("R1").waitFor();
    await agent("board rm travail-t331");
    await agent("board rm rangees-t331");
  });

  test("the cards chosen make a new board of the same workshop; one Undo takes it all back (T366)", async () => {
    const [a, b, c] = await agent(
      'board new "Au travail" --format kanban --id travail-t366\nadd task "Un" --lane doing --alias un\nadd task "Deux" --alias deux\nadd task "Trois"\nlink @un @deux',
    );
    await page.locator(".board-picker select").selectOption("travail-t366");
    const board = async (id: string) => (await workspace()).boards.find((x) => x.id === id);
    const ids = async (id: string) => ((await board(id))?.elements ?? []).map((e) => e.id).join();
    await card(a).click();
    await card(b).click({ modifiers: ["Shift"] });
    const menu = page
      .locator(".chosen-bar")
      .getByRole("combobox", { name: "Move the 2 cards chosen to a column or a board" });
    await menu.selectOption("new:");
    const ask = page.locator("dialog.board-from");
    await ask.waitFor();
    // Named after the first card chosen, to be named otherwise; the keyboard in its title.
    const title = ask.locator('input[name="title"]');
    expect(await title.inputValue()).toBe("Un");
    expect(await page.evaluate(() => document.activeElement?.getAttribute("name"))).toBe("title");
    await title.fill("Sous-sujet");
    await ask.getByRole("button", { name: "Create and move 2 cards" }).click();
    await until("the cards on the new board", async () => (await ids("sous-sujet")) === `${a},${b}`);
    const made = await board("sous-sujet");
    expect(made?.format).toBe("kanban");
    expect(made?.elements.find((e) => e.id === a)?.lane).toBe("doing");
    expect(made?.edges).toHaveLength(1);
    expect(await ids("travail-t366")).toBe(c);
    // One Undo, on the board they left, brings the cards home and takes the new board away (T442).
    await page.locator(".undo button").first().click();
    await until("the new board gone", async () => (await board("sous-sujet")) === undefined);
    expect(await ids("travail-t366")).toBe(`${a},${b},${c}`);
    await page.locator(".board-picker select").selectOption("commande");
    await card("R1").waitFor();
    await agent("board rm travail-t366");
  });

  test("Archive… on the done column says what goes and what stays, then one Undo brings all back (T443)", async () => {
    await agent('board new "Archives" --format kanban --id archives-t443');
    const [story, held, remise] = await agent(
      'board new "Au travail" --format kanban --id travail-t443\nadd story "Panier" --lane doing --alias panier\nadd task "Prix" --from @panier --lane done\nadd task "Remise" --lane done --alias remise\nadd task "Export" --lane done',
    );
    await page.locator(".board-picker select").selectOption("travail-t443");
    const ids = async (board: string) =>
      ((await workspace()).boards.find((x) => x.id === board)?.elements ?? []).map((e) => e.id).join();
    const before = await ids("travail-t443");
    await card(held).waitFor();
    await page.locator(".layer-heads .lane-archive").click();
    const ask = page.locator("dialog.archive-ask");
    await ask.waitFor();
    expect(await ask.locator("select.archive-to").inputValue()).toBe("archives-t443");
    expect(await ask.locator(".archive-staying li").allTextContents()).toEqual([
      `${held} Prix — held by its story ${story} Panier`,
    ]);
    expect(await ask.locator(".archive-leaving li").count()).toBe(2);
    expect(await ask.locator(".archive-leaving").textContent()).toContain(`${remise} Remise`);
    await ask.locator("button.archive-go", { hasText: "Archive 2 cards" }).click();
    await until("gone to the archive", async () => (await ids("archives-t443")).split(",").length === 2);
    expect(await ids("travail-t443")).toBe(`${story},${held}`);
    // One Undo, on the board the cards left, takes the whole archive back (T442).
    await page.locator(".undo button").first().click();
    await until("all back", async () => (await ids("travail-t443")) === before);
    expect(await ids("archives-t443")).toBe("");
    // Back on the board the tests after this one read, where the suite has it.
    if ((await page.locator(".board-picker select option[value='commande']").count()) > 0) {
      await page.locator(".board-picker select").selectOption("commande");
      await card("R1").waitFor();
    }
    await agent("board rm travail-t443");
    await agent("board rm archives-t443");
  });

  test("a card opens the board that details it by its mark, and the board's head goes back to it (S13)", async () => {
    const [system] = await agent(
      'board new "Contexte" --format c4-context --id ctx-s13\nadd system "Banque"',
    );
    await agent(`board new "Détail" --format c4-container --id detail-s13 --on ${system}`);
    await page.locator(".board-picker select").selectOption("ctx-s13");
    const mark = card(system).locator("a.card-opens");
    await mark.waitFor();
    await mark.click();
    await until(
      "the board it opens",
      async () => (await page.locator(".board-picker select").inputValue()) === "detail-s13",
    );
    const up = page.locator(".board-origin button");
    expect(await up.textContent()).toBe("↑ Banque");
    await up.click();
    await until(
      "back on its card",
      async () => (await page.locator(".board-picker select").inputValue()) === "ctx-s13",
    );
    expect(await page.locator(".card-panel-opens button").textContent()).toContain("Détail");
    // Back on the board the tests after this one read, where the suite has it.
    if ((await page.locator(".board-picker select option[value='commande']").count()) > 0) {
      await page.locator(".board-picker select").selectOption("commande");
      await card("R1").waitFor();
    }
    await agent("board rm detail-s13");
    await agent("board rm ctx-s13");
  });

  test("a system makes its containers from its panel, then ⋯ opens them, sending nothing (T569)", async () => {
    const [system] = await agent(
      'board new "Contexte" --format c4-context --id ctx-t569\nadd system "Caisse"',
    );
    await page.locator(".board-picker select").selectOption("ctx-t569");
    const on = async () => (await page.locator(".board-picker select").inputValue()) as string;
    const made = async () => (await workspace()).boards.find((b) => b.origin === system)?.id;
    await card(system).click();
    const row = page.locator(".card-panel-opens button");
    await until("the panel offers to make them", async () =>
      /containers|conteneurs/.test((await row.textContent()) ?? ""),
    );
    await row.click();
    await until(
      "its containers made, and opened",
      async () => (await made()) !== undefined && (await on()) === (await made()),
    );
    await page.locator(".board-origin button").click();
    await until("back on the context", async () => (await on()) === "ctx-t569");
    const seq = (await workspace()).seq;
    await card(system).click();
    await page.locator(".card-tools .card-more summary").click();
    await page.locator(".card-tools .card-more button.card-containers").click();
    await until("opened, not made again", async () => (await on()) === (await made()));
    expect((await workspace()).seq).toBe(seq);
    // Back on the board the tests after this one read, where the suite has it.
    if ((await page.locator(".board-picker select option[value='commande']").count()) > 0) {
      await page.locator(".board-picker select").selectOption("commande");
      await card("R1").waitFor();
    }
    await agent(`board rm ${await made()}`);
    await agent("board rm ctx-t569");
  });

  test("a C4 context: a person, a system and an external one drawn each its way, a detail read on the card, Snap (T671)", async () => {
    const [person, system, outside = ""] = await agent(
      [
        'board new "Contexte" --format c4-context --id ctx-t671',
        'add person "Client" --alias p',
        'add system "Boutique" --from @p --edge "commande" --detail "Vend le café en ligne" --alias y',
        'add external "Banque" --from @y --edge "débite"',
      ].join("\n"),
    );
    try {
      await page.locator(".board-picker select").selectOption("ctx-t671");
      await card(outside).waitFor();
      // Each kind its shape: a person's head on its body, a system's box, an external one shaded.
      const shape = (id: string) =>
        card(id)
          .locator(".card-shape")
          .first()
          .evaluate((el) => ({ tag: el.tagName, shaded: el.classList.contains("is-shaded") }));
      expect(await shape(person)).toEqual({ tag: "path", shaded: false });
      expect(await shape(system)).toEqual({ tag: "rect", shaded: false });
      expect(await shape(outside)).toEqual({ tag: "rect", shaded: true });
      // The detail is its description, written on the card under its name.
      expect(await card(system).locator(".card-blurb").textContent()).toContain("Vend le café en ligne");
      await until("the link is drawn, named", async () =>
        (
          (await page.locator(`g.conn[data-src="${person}"][data-dst="${system}"]`).textContent()) ?? ""
        ).includes("commande"),
      );
      await snapThenNudge("ctx-t671", outside, "ArrowRight");
    } finally {
      await backToCommande();
      await agent("board rm ctx-t671");
    }
  });

  test("a class diagram: a class made from the palette, its properties a list, a link with its multiplicity, Snap (T671)", async () => {
    const [order] = await agent(
      'board new "Modèle" --format class-diagram --id classes-t671\nadd class "Commande" --detail "id: string\\ntotal: number"',
    );
    try {
      await page.locator(".board-picker select").selectOption("classes-t671");
      await card(order).waitFor();
      await paletteType("Class").click();
      await typeInEditor("Ligne");
      const classes = async () =>
        (await workspace()).boards.find((b) => b.id === "classes-t671")?.elements ?? [];
      await until("the class is made", async () => (await classes()).some((e) => e.label === "Ligne"));
      const line = (await classes()).find((e) => e.label === "Ligne")?.id ?? "";
      await card(line).waitFor();
      // Its properties one a line, under a rule.
      const listed = card(order).locator(".card-blurb.is-list tspan");
      expect(await listed.allTextContents()).toEqual(["id: string", "total: number"]);
      expect(await card(order).locator(".card-rule").count()).toBe(1);
      await agent(`link ${order} ${line} "1..*" --board classes-t671`);
      await until("the link is drawn, its multiplicity on it", async () =>
        (
          (await page.locator(`g.conn[data-src="${order}"][data-dst="${line}"]`).textContent()) ?? ""
        ).includes("1..*"),
      );
      await snapThenNudge("classes-t671", line, "ArrowDown");
    } finally {
      await backToCommande();
      await agent("board rm classes-t671");
    }
  });

  test("impact / effort: Shift and an arrow take a card to the next cell, right then down, the keyboard on it (T671)", async () => {
    const [item = ""] = await agent(
      'board new "Tri" --format impact-effort --id tri-t671\nadd item "Cache" --lane quick',
    );
    try {
      await page.locator(".board-picker select").selectOption("tri-t671");
      await card(item).waitFor();
      const lane = async () => (await elementOf("tri-t671", item))?.lane;
      const held = () =>
        until("the card has the keyboard", () =>
          page.evaluate((id) => document.activeElement?.getAttribute("data-id") === id, item),
        );
      await card(item).focus();
      // Each key once the card stands still in its new cell, the keyboard on it: the page reads the board it has painted.
      for (const [key, cell] of [
        ["ArrowRight", "bet"],
        ["ArrowDown", "avoid"],
        ["ArrowLeft", "fill"],
        ["ArrowUp", "quick"],
      ] as const) {
        await held();
        await page.keyboard.press(`Shift+${key}`);
        await until(`Shift+${key} takes it to ${cell}`, async () => (await lane()) === cell);
        await settled(item);
      }
      await held();
    } finally {
      await backToCommande();
      await agent("board rm tri-t671");
    }
  });
});

describe("the session beside the board", () => {
  test("prompt, tool calls and tasks follow the terminal", async () => {
    await hook({ hook_event_name: "UserPromptSubmit", prompt: "Modélise le passage de commande" });
    await page.waitForFunction(
      () => document.querySelector(".status-text")?.textContent === "Claude is thinking",
    );
    expect(await page.locator(".turns .prompt").last().textContent()).toContain(
      "Modélise le passage de commande",
    );

    await hook({
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
      tool_use_id: "t1",
      tool_input: { command: "bun test" },
    });
    await page.waitForFunction(
      () => document.querySelector(".status-text")?.textContent === "Claude is running Bash bun test",
    );
    expect(await page.locator(".tools li.tool-running").textContent()).toContain("Bash bun test");

    await hook({
      hook_event_name: "PostToolUse",
      tool_name: "TodoWrite",
      tool_use_id: "t1",
      tool_input: {
        todos: [
          { content: "Poser les événements", status: "completed" },
          { content: "Trouver les règles", status: "in_progress" },
        ],
      },
    });
    await page.locator(".tools li.tool-ok").waitFor();
    // The tasks come with the tool's end, and may be drawn a frame after it (T323).
    const tasks = ["☑ Poser les événements", "◐ Trouver les règles"];
    await until("the tasks drawn", async () =>
      Bun.deepEquals(await page.locator(".todos li").allTextContents(), tasks),
    );
    await shot("03-session");

    // Why Claude waits is said in the page's words; a reason it does not know stays in the tooltip (T221).
    await hook({ hook_event_name: "Notification", message: "Claude needs your permission to use Bash" });
    await page.waitForFunction(
      () =>
        document.querySelector(".status-text")?.textContent ===
        "Claude is waiting for you in the terminal to allow Bash",
    );
    await hook({ hook_event_name: "Notification", message: "Claude Code login expired" });
    await page.waitForFunction(
      () => document.querySelector(".status-text")?.getAttribute("title") === "Claude Code login expired",
    );
    // The eye reads the sentence alone; who cannot rest a pointer on it hears the reason after it.
    expect(await status().textContent()).toBe(
      "Claude is waiting for you in the terminal Claude Code login expired",
    );
    expect(
      await status()
        .locator(".said-only")
        .evaluate((el) => el.getBoundingClientRect().width),
    ).toBe(1);

    await hook({ hook_event_name: "Stop", last_assistant_message: "Voilà le **premier jet**." });
    await page.waitForFunction(
      () => document.querySelector(".status-text")?.textContent === "Claude is idle",
    );
    // Claude's last words close the turn, read as a note is (T377).
    const reply = page.locator(".turns > li").last().locator(".turn-reply");
    expect(await reply.textContent()).toBe("Voilà le premier jet.");
    expect(await reply.locator("strong").textContent()).toBe("premier jet");
  });
});

describe("the human edits, the agent is told", () => {
  // These tests read what an idle Claude is told: a turn a failed test above left open is closed first (T323).
  beforeAll(async () => {
    await hook({ hook_event_name: "Stop" });
    await status()
      .filter({ hasText: /^Claude is idle$/ })
      .waitFor();
  });

  test("a sticky added from the palette", async () => {
    await paletteType("Event").click();
    await typeInEditor("Paiement accepté");
    await card("E3").waitFor();
    expect(await card("E3").textContent()).toContain("Paiement accepté");
    expect(await pending()).toContain('+ E3 event "Paiement accepté"');
  });

  test("a double-click renames in place", async () => {
    await card("E1").dblclick();
    const editor = page.locator("textarea.card-editor");
    await editor.waitFor({ state: "visible" });
    expect(await editor.inputValue()).toBe("Commande passée");
    await typeInEditor("Commande validée");
    await page.waitForFunction(
      () =>
        document.querySelector('g.card[data-id="E1"]')?.textContent?.includes("Commande validée") ?? false,
    );
    expect(await pending()).toContain("~ E1");
  });

  test("on a sequence, a message's arrow is its card: clicked, it is chosen; double-clicked, renamed (T585)", async () => {
    const [, , message = ""] = await agent(
      'board new "Connexion" --format sequence --id fleche-carte\nadd person "Client" --alias client\nadd external "Banque" --alias banque\nlink @client @banque "login"',
    );
    // No container here: a later test (T413) counts on its own being CT1, ids being minted for the whole project.
    await page.locator(".board-picker select").selectOption("fleche-carte");
    const arrow = card(message).locator("rect.card-arrow-hit");
    await arrow.click();
    await until("the message chosen", async () =>
      ((await card(message).getAttribute("class")) ?? "").includes("is-selected"),
    );
    await arrow.dblclick();
    const editor = page.locator("textarea.card-editor");
    await editor.waitFor({ state: "visible" });
    expect(await editor.inputValue()).toBe("login");
    await typeInEditor("se connecter");
    await until(
      "the message renamed",
      async () => (await elementOf("fleche-carte", message))?.label === "se connecter",
    );
    await page.locator(".board-picker select").selectOption("commande");
    await card("E1").waitFor();
    await agent("board rm fleche-carte");
  });

  test("on a sequence, a message dragged above another, or by Shift and an arrow, takes its row; the agent is told, one Undo puts it back (T598)", async () => {
    const [, , first = "", second = ""] = await agent(
      'board new "Connexion" --format sequence --id ordre-messages\nadd person "Client" --alias client\nadd external "Banque" --alias banque\nlink @client @banque "login"\nlink @banque @client "jeton"',
    );
    const order = async () =>
      (await workspace()).boards
        .find((b) => b.id === "ordre-messages")
        ?.elements.map((e) => e.id)
        .filter((id) => id === first || id === second);
    await page.locator(".board-picker select").selectOption("ordre-messages");
    const above = await settled(first);
    await dragTo(second, above.x + above.width / 2, above.y + 2);
    await until("the second message first", async () => (await order())?.[0] === second);
    expect(await pending()).toContain(`→ ${second} moved before ${first}`);
    await page.locator("button", { hasText: "Undo" }).first().click();
    await until("the messages in their order again", async () => (await order())?.[0] === first);
    // Shift and an arrow does it too, from the keyboard: once the page shows the order given back.
    await until("the page shows the first message above", async () => {
      const [a, b] = [await card(first).boundingBox(), await card(second).boundingBox()];
      return a !== null && b !== null && a.y < b.y;
    });
    await card(second).focus();
    await page.keyboard.press("Shift+ArrowUp");
    await until("the second message first, by the keyboard", async () => (await order())?.[0] === second);
    await page.locator("button", { hasText: "Undo" }).first().click();
    await until("the messages in their order again, once more", async () => (await order())?.[0] === first);
    await page.locator(".board-picker select").selectOption("commande");
    await card("E1").waitFor();
    await agent("board rm ordre-messages");
  });

  test("on a sequence, a link drawn between two participants is a message named in its editor (T599)", async () => {
    const [client = "", banque = ""] = await agent(
      'board new "Connexion" --format sequence --id message-page\nadd person "Client" --alias client\nadd external "Banque" --alias banque',
    );
    const messages = async () =>
      (await workspace()).boards
        .find((b) => b.id === "message-page")
        ?.elements.filter((e) => e.type === "message") ?? [];
    await page.locator(".board-picker select").selectOption("message-page");
    // By the keys alone: L on the sender, the keyboard to the receiver, Space.
    await card(client).focus();
    await page.keyboard.press("l");
    await card(banque).focus();
    await page.keyboard.press("Space");
    await until(
      "the message born, named by its kind",
      async () => (await messages())[0]?.label === "message",
    );
    // Its editor opens on the word, chosen: what is typed replaces it.
    const editor = page.locator("textarea.card-editor");
    await editor.waitFor({ state: "visible" });
    expect(await editor.inputValue()).toBe("message");
    await typeInEditor("login");
    await until("the message renamed", async () => (await messages())[0]?.label === "login");
    const message = (await messages())[0]?.id ?? "";
    expect(await card(message).locator("path.card-arrow").count()).toBe(1);
    // The message born is the card chosen, not its receiver.
    await until("the message chosen", async () =>
      ((await card(message).getAttribute("class")) ?? "").includes("is-selected"),
    );
    await page.locator(".board-picker select").selectOption("commande");
    await card("E1").waitFor();
    await agent("board rm message-page");
  });

  test("a drag moves a sticky to another step", async () => {
    const col = async (id: string): Promise<number | undefined> => (await elementOf("commande", id))?.col;
    expect(await col("E3")).toBe(3);
    const target = await centre("E1");
    await dragTo("E3", target.x, target.y);
    await until("E3 is in step 1", async () => (await col("E3")) === 1);
    // Net of back-and-forth: added then moved reads as added there.
    expect(await pending()).toContain('+ E3 event "Paiement accepté" (col 1)');

    // Dropped where it already is: nothing is recorded and the card glides back.
    const home = await centre("E2");
    await dragTo("E2", home.x, home.y + 60);
    // It glides back from where it was let go: a card still there at the first look has not started yet (T554).
    await until("E2 back at its place", async () => {
      const at = await centre("E2");
      return at.x === home.x && at.y === home.y;
    });
    expect(await col("E2")).toBe(2);

    const first = await centre("E1");
    await dragTo("E2", first.x, first.y);
    await until("E2 is in step 1", async () => (await col("E2")) === 1);
    expect(await pending()).toContain("→ E2 moved col 2 → 1");
  });

  test("the card toolbar pins a note for Claude", async () => {
    await card("R1").click();
    await page.locator(".card-tools button", { hasText: "Note for Claude" }).click();
    await typeInEditor("L'entrepôt réserve, pas nous");
    await page.locator(".notes .thread").waitFor();
    expect(await page.locator(".notes h2").textContent()).toBe("Open notes (1)");
    expect(await page.locator(".notes .thread").textContent()).toContain("L'entrepôt réserve, pas nous");
  });

  test("the keyboard does it too: select, link, delete", async () => {
    await card("H1").focus();
    const hint = page.locator(".linking-hint");
    expect(await hint.isVisible()).toBe(false);
    await page.keyboard.press("l");
    // While a link is drawn, the board says what comes next, to the eye and to a screen reader (T265).
    await hint.waitFor({ state: "visible" });
    // It names the keys that end the gesture, not the mouse alone (T279).
    expect(await hint.textContent()).toBe("Arrows to the other card, then Space · or click it · Esc cancels");
    await until("the hint is said", async () =>
      ((await page.locator(".spoken").textContent()) ?? "").includes("Arrows to the other card, then Space"),
    );
    // Esc lets the link go: the hint leaves, no link is made.
    await page.keyboard.press("Escape");
    await hint.waitFor({ state: "hidden" });
    // By the keys alone: L, the keyboard taken to the other card, Space. The link made is said, as the handle says it.
    await card("H1").focus();
    await page.keyboard.press("l");
    await hint.waitFor({ state: "visible" });
    await card("E2").focus();
    await page.keyboard.press("Space");
    await page.waitForFunction(() => document.querySelectorAll("g.conn").length === 5);
    await hint.waitFor({ state: "hidden" });
    await until("the link made is said", async () =>
      ((await page.locator(".spoken").textContent()) ?? "").includes("Link H1 → E2 made"),
    );
    // Asked for again, the link is left as it is, and said to be there.
    await card("H1").focus();
    await page.keyboard.press("l");
    await card("E2").focus();
    await page.keyboard.press("Space");
    await until("the link there is said", async () =>
      ((await page.locator(".spoken").textContent()) ?? "").includes("Link H1 → E2 is there already"),
    );
    // From the bar of a card, Link gives the card the keyboard: the arrows go on from it.
    await card("H1").click();
    await page.locator(".card-tools .card-more summary").click();
    await page.locator(".card-tools .card-more .menu-items button", { hasText: /^Link$/ }).click();
    await hint.waitFor({ state: "visible" });
    await until("the card holds the keyboard", () =>
      page.evaluate(() => document.activeElement?.getAttribute("data-id") === "H1"),
    );
    await page.keyboard.press("Escape");
    await card("H1").focus();
    await page.keyboard.press("Delete");
    await card("H1").waitFor({ state: "detached" });
  });

  test("Escape never leaves the keyboard on the page: it goes back to the card (T277, T280)", async () => {
    const holds = () =>
      page.evaluate(() => {
        const at = document.activeElement;
        return at?.getAttribute("data-id") ?? `${at?.tagName}.${at?.getAttribute("class") ?? ""}`;
      });
    const field = page.locator("textarea.card-panel-editor");
    // From a card, E writes its detail in the panel; Escape gives the card the keyboard back.
    await card("E2").focus();
    await page.keyboard.press("e");
    await until("the detail is being written", async () => (await holds()).includes("card-panel-editor"));
    await page.keyboard.press("Escape");
    await until("the card has the keyboard back", async () => (await holds()) === "E2");
    // From the button of the panel: Escape gives the button the keyboard back, and Escape again the card.
    await card("E2").click();
    await page.getByRole("tab", { name: "Detail" }).click();
    await page.locator("button.edit-detail").click();
    await field.waitFor();
    await page.keyboard.press("Escape");
    await until("the button has the keyboard back", async () => (await holds()).includes("edit-detail"));
    await page.keyboard.press("Escape");
    await until("then the card", async () => (await holds()) === "E2");
    // A card chosen is let go by Escape, and keeps the keyboard: the arrows go on from it.
    await card("E2").click();
    await page.keyboard.press("Escape");
    await until("no card chosen", async () => (await page.locator("g.card.is-selected").count()) === 0);
    expect(await holds()).toBe("E2");
    // After a link made by the keys, the card reached is chosen; Escape lets it go the same way.
    await card("E2").focus();
    await page.keyboard.press("l");
    await card("E3").focus();
    await page.keyboard.press("Space");
    await until(
      "the card reached is chosen",
      async () => (await page.locator("g.card.is-selected").count()) === 1,
    );
    await page.keyboard.press("Escape");
    await until("let go", async () => (await page.locator("g.card.is-selected").count()) === 0);
    expect(await holds()).toBe("E3");
    await agent("unlink E2 E3", "commande");
  });

  test("I reads the detail of a card in its panel, the keyboard with it, and writes nothing (T276)", async () => {
    await agent('detail E2 "Le paiement est confirmé par la banque."', "commande");
    await card("E2").focus();
    await page.keyboard.press("i");
    const panel = page.locator(".card-panel");
    await until("the panel of the card holds the keyboard", () =>
      page.evaluate(() => document.activeElement?.classList.contains("card-panel") ?? false),
    );
    // The detail Claude just wrote reaches the page a moment after the key.
    await until("the detail is read in the panel", async () =>
      ((await panel.locator(".card-panel-detail").textContent()) ?? "").includes("confirmé par la banque"),
    );
    // It is read, not written: no field is open.
    expect(await page.locator("textarea.card-panel-editor").count()).toBe(0);
    expect(await panel.locator("h2").textContent()).toContain("E2");
    // Escape gives the card the keyboard back; not chosen before, the card is not chosen after.
    await page.keyboard.press("Escape");
    const onCard = () => page.evaluate(() => document.activeElement?.getAttribute("data-id") === "E2");
    await until("the card has the keyboard back", onCard);
    await until("and is let go", async () => (await page.locator("g.card.is-selected").count()) === 0);
    // Chosen before, it stays chosen: reading its detail changes nothing of the choice.
    await page.keyboard.press("Space");
    await page.locator('g.card.is-selected[data-id="E2"]').waitFor();
    await page.keyboard.press("i");
    await until("the panel holds the keyboard again", () =>
      page.evaluate(() => document.activeElement?.classList.contains("card-panel") ?? false),
    );
    await page.keyboard.press("Escape");
    await until("the card has the keyboard back, still chosen", onCard);
    expect(await page.locator('g.card.is-selected[data-id="E2"]').count()).toBe(1);
    // Left, the panel is as it was: a click in its words takes the keyboard from nothing.
    expect(await panel.getAttribute("tabindex")).toBeNull();
    await page.keyboard.press("Escape");
  });

  test("E in the panel of a card writes its detail, as on the card (T405)", async () => {
    await card("E2").focus();
    await page.keyboard.press("i");
    await until("the panel of the card holds the keyboard", () =>
      page.evaluate(() => document.activeElement?.classList.contains("card-panel") ?? false),
    );
    await page.keyboard.press("e");
    const field = page.locator("textarea.card-panel-editor");
    await field.waitFor({ state: "visible" });
    expect(await field.evaluate((f) => f === document.activeElement)).toBe(true);
    expect(await field.inputValue()).toContain("confirmé par la banque");
    // An e typed in the field is a letter, not the key: it writes.
    await page.keyboard.press("e");
    expect(await field.inputValue()).toMatch(/^e/);
    // Escape leaves the detail as it was.
    const before = (await workspace()).seq;
    await page.keyboard.press("Escape");
    await field.waitFor({ state: "hidden" });
    expect((await workspace()).seq).toBe(before);
    await page.keyboard.press("Escape");
  });

  test("A on a card adds a card linked from it, and so does the list under its ⋯ (T272)", async () => {
    const commande = async () => (await workspace()).boards.find((b) => b.id === "commande");
    const before = (await commande())?.elements.length ?? 0;
    await card("E2").focus();
    await page.keyboard.press("a");
    await typeInEditor("Stock décompté");
    await until("the card is added", async () => ((await commande())?.elements.length ?? 0) === before + 1);
    const board = await commande();
    const added = board?.elements.find((el) => el.label === "Stock décompté");
    const from = board?.elements.find((el) => el.id === "E2");
    // Of the kind of the card it comes from, in its step, and linked from it.
    expect(added?.type).toBe("event");
    expect(added?.col).toBe(from?.col);
    expect(board?.edges.some((e) => e.src === "E2" && e.dst === added?.id)).toBe(true);
    // It takes the keyboard, as any card added.
    await until("the card added holds the keyboard", () =>
      page.evaluate((id) => document.activeElement?.getAttribute("data-id") === id, added?.id ?? ""),
    );
    // By the mouse: the list under ⋯ opens the same editor.
    await card("E2").click();
    await page.locator(".card-tools .card-more summary").click();
    await page.locator(".card-tools .card-more .menu-items button", { hasText: "Add a linked card" }).click();
    const editor = page.locator("textarea.card-editor");
    await editor.waitFor({ state: "visible" });
    await editor.press("Escape");
    await editor.waitFor({ state: "hidden" });
    expect((await commande())?.elements.length).toBe(before + 1);
    // Given up, the card it came from has the keyboard back.
    await until("the keyboard is back on the card", () =>
      page.evaluate(() => document.activeElement?.getAttribute("data-id") === "E2"),
    );
    await agent(`rm ${added?.id}`, "commande");
    await page.keyboard.press("Escape");
  });

  test("the footer counts what Claude has not read, and says when it will read it", async () => {
    const told = await page.locator(".pending").textContent();
    expect(told).toMatch(/^\d+ changes not read yet · /);
    expect(told).toContain("Claude will read them at your next message in the terminal.");
    const lines = (await pending()).split("\n").filter((line) => line.startsWith("  ")).length;
    expect(Number(/^\d+/.exec(told ?? "")?.[0])).toBe(lines);
    await shot("04-human-edited");
  });

  test("handing over wakes a waiting agent with the digest", async () => {
    const waiting = fetch(`${running.url}/api/wait?session=${SESSION}&timeout=20000`).then(
      (response) => response.json() as Promise<{ outcome: string; text: string }>,
    );
    await page.waitForFunction(
      () => document.querySelector(".status-text")?.textContent === "Claude is waiting for you to send",
    );
    expect(await page.locator(".pending").textContent()).toContain("Claude reads them as soon as you send.");
    // One session runs: the one the turn goes to is said on the button only, not on a line of its own.
    expect(await page.locator(".pass button").getAttribute("title")).toMatch(
      /^Send to Claude \((⌘↵|Ctrl \+ Enter)\) · To the session .+ · s1$/,
    );
    expect(await page.locator(".pass button.primary").textContent()).toBe("Send to Claude");
    await shot("05-listening");

    await page.locator(".pass textarea").fill("J'ai corrigé la règle, continue");
    // From the board, not only from the field: ⌘↵ or Ctrl+Enter sends, the word typed with it.
    // A card holding the keyboard does not take the chord for its own Enter, which renames it.
    await card("R1").focus();
    await page.keyboard.press("ControlOrMeta+Enter");
    const waited = await waiting;
    expect(await page.locator("textarea.card-editor").isVisible()).toBe(false);
    expect(waited.outcome).toBe("passed");
    expect(waited.text).toContain("J'ai corrigé la règle, continue");
    expect(waited.text).toContain("Paiement accepté");
    expect(waited.text).toContain("L'entrepôt réserve, pas nous");
    await page.waitForFunction(
      () => document.querySelector(".pending")?.textContent === "Claude is up to date",
    );
  });

  test("Send to Claude wakes the waiting agent in well under half a second", async () => {
    // The Stop hook the plugin runs with --rewake, parked until the human hands over; exit 2 wakes Claude.
    const parked = runHook({ session_id: SESSION, cwd: root, hook_event_name: "Stop" }, {}, true);
    await page.waitForFunction(
      () => document.querySelector(".status-text")?.textContent === "Claude is waiting for you to send",
    );
    await page.locator(".pass textarea").fill("Mesure du réveil");
    const before = performance.now();
    await page.locator(".pass button").click();
    const result = await parked;
    const elapsed = performance.now() - before;
    console.log(`Send to Claude → agent woken: ${elapsed.toFixed(0)} ms`);
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("Mesure du réveil");
    expect(elapsed).toBeLessThan(500);
    // "Up to date" held before the wake too: what says the wake reached the page is Claude no longer waiting.
    await page.waitForFunction(
      () => document.querySelector(".status-text")?.textContent !== "Claude is waiting for you to send",
    );
  });

  /**
   * What Claude Code runs on `event`, as the plugin declares it: the background hooks that can wake Claude, for a
   * notification only those whose matcher is its type (T336).
   */
  function wakeOn(event: string, payload: Record<string, unknown> = {}): ReturnType<typeof runHook>[] {
    const file = JSON.parse(
      readFileSync(join(import.meta.dir, "..", "..", "hooks", "hooks.json"), "utf8"),
    ) as {
      hooks: Record<string, { matcher?: string; hooks: { command: string; asyncRewake?: boolean }[] }[]>;
    };
    const kind = payload.notification_type;
    return (file.hooks[event] ?? [])
      .filter((group) => group.matcher === undefined || group.matcher === kind)
      .flatMap((group) => group.hooks.filter((parked) => parked.asyncRewake))
      .map(() => hook({ hook_event_name: event, ...payload }, true));
  }

  /** Hands over from the page to the hooks parked; gives what they returned once the page saw Claude woken. */
  async function handOver(words: string, parked: ReturnType<typeof runHook>[]) {
    await status()
      .filter({ hasText: /^Claude is waiting for you to send$/ })
      .waitFor();
    await page.locator(".pass textarea").fill(words);
    await page.locator(".pass button").click();
    const results = await Promise.all(parked);
    await page.waitForFunction(
      () => document.querySelector(".status-text")?.textContent !== "Claude is waiting for you to send",
    );
    return results;
  }

  test("an image pasted in the message to Claude reaches it by the path it reads it at (T346)", async () => {
    const parked = hook({ hook_event_name: "Stop" }, true);
    await page.waitForFunction(
      () => document.querySelector(".status-text")?.textContent === "Claude is waiting for you to send",
    );
    const message = page.locator(".pass textarea");
    await message.fill("Vois l'écran : ");
    await message.press("End");
    await pastePixel(message);
    await until("the image is cited in the message", async () =>
      /!\[\]\(files\/[0-9a-f]{64}\.png\)$/.test(await message.inputValue()),
    );
    await page.locator(".pass button").click();
    const result = await parked;
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain(`![](${dataDir(root)}/files/`);
  });

  test("a session resumed, with no turn ended since, is woken by Send to Claude (T336)", async () => {
    const parked = wakeOn("SessionStart", { source: "resume" });
    expect(parked.length).toBe(1);
    const [result] = await handOver("Après la reprise", parked);
    expect(result?.exitCode).toBe(2);
    expect(result?.stderr).toContain("Après la reprise");
  });

  test("a turn cut short, with no Stop, is woken once Claude Code says the prompt is idle (T336)", async () => {
    try {
      await hook({ hook_event_name: "UserPromptSubmit", prompt: "Un tour interrompu" });
      expect(wakeOn("Notification", { notification_type: "permission_prompt" }).length).toBe(0);
      const parked = wakeOn("Notification", {
        notification_type: "idle_prompt",
        message: "Claude is waiting for your input",
      });
      expect(parked.length).toBe(1);
      const [result] = await handOver("Après l'interruption", parked);
      expect(result?.exitCode).toBe(2);
      expect(result?.stderr).toContain("Après l'interruption");
    } finally {
      // The turn cut short is closed, as the next tests read an idle Claude.
      await hook({ hook_event_name: "Stop" });
      await status()
        .filter({ hasText: /^Claude is idle$/ })
        .waitFor();
    }
  });

  test("a hand-over from another session wakes once with its words; Stop and idle_prompt then wait (T387)", async () => {
    const board = (await workspace()).boards[0]?.id ?? "";
    const fromOther = await fetch(`${running.url}/api/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        actor: "agent",
        session: "autre-sonde",
        commands: parseBatch(`pass "Relis la carte" --to agent --for ${SESSION}`, board),
      }),
    });
    expect(fromOther.ok).toBe(true);
    const woken = await hook({ hook_event_name: "Stop" }, true);
    expect(woken.exitCode).toBe(2);
    expect(woken.stderr).toContain("Another session passed you the turn: Relis la carte");
    // Told once: the turn's end and the idle prompt that follow park, and wake nobody.
    const atStop = hook({ hook_event_name: "Stop" }, true);
    const atIdle = wakeOn("Notification", { notification_type: "idle_prompt" });
    await until("one wait parked", async () => {
      const health = (await (await fetch(`${running.url}/health`)).json()) as { listening: number };
      return health.listening === 1;
    });
    // The next prompt lets the parked waits go, with nothing said.
    await hook({ hook_event_name: "UserPromptSubmit", prompt: "Merci" });
    for (const result of await Promise.all([atStop, ...atIdle])) expect(result.exitCode).toBe(0);
    await hook({ hook_event_name: "Stop" });
    await status()
      .filter({ hasText: /^Claude is idle$/ })
      .waitFor();
  });

  test("handing over while Claude is not listening says what will make it read", async () => {
    await page.locator(".pass textarea").fill("Un mot pour plus tard");
    await page.locator(".pass textarea").press("Enter");
    await page.locator(".toast", { hasText: "Sent." }).waitFor();
    expect(await page.locator(".toast").textContent()).toContain("at your next message in the terminal");
    expect(await page.locator(".pass textarea").inputValue()).toBe("");
    // Handing over again without a word does not erase the word already said.
    await page.locator(".pass button").click();
    await until("Claude would be told the word", async () =>
      (await pending()).includes("The human passed you the turn: Un mot pour plus tard"),
    );
  });

  test("a message being typed for Claude survives Claude handing the turn over, keyboard included", async () => {
    const field = page.locator(".pass textarea");
    await field.click();
    await page.keyboard.type("Bonne idée, le focus");
    await agent('pass "Qui réserve le stock ?"', "commande");
    await page.locator(".theirs", { hasText: "Qui réserve le stock ?" }).waitFor();
    expect(await field.inputValue()).toBe("Bonne idée, le focus");
    await page.keyboard.type(" !");
    expect(await field.inputValue()).toBe("Bonne idée, le focus !");
    await field.fill("");
  });

  test("the message for Claude takes several lines: it grows on focus, Shift+Enter breaks the line", async () => {
    const field = page.locator(".pass textarea");
    const height = async () => (await field.boundingBox())?.height ?? 0;
    await card("R1").focus();
    const resting = await height();
    await field.click();
    // Room to write as soon as the field has the keyboard, and back to one line once it is left.
    await until("the field grows on focus", async () => (await height()) > resting * 2);
    await page.keyboard.type("Deux choses :");
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type("le stock, puis le paiement");
    expect(await field.inputValue()).toBe("Deux choses :\nle stock, puis le paiement");
    await page.keyboard.press("Enter");
    await page.locator(".toast", { hasText: "Sent." }).waitFor();
    expect(await field.inputValue()).toBe("");
    await until("Claude would be told both lines", async () =>
      (await pending()).includes("Deux choses :\nle stock, puis le paiement"),
    );
    await card("R1").focus();
    await until("the field is back to one line", async () => (await height()) <= resting + 1);
  });
});

describe("the bottom bar's field (S522)", () => {
  test("empty and at rest, it stays one line tall and takes the room left of the button, in English and French (T659)", async () => {
    const field = page.locator(".pass textarea");
    const language = page.locator("select.language");
    const oneLine = async () =>
      field.evaluate((el) => {
        const style = getComputedStyle(el);
        const line = Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.2;
        const frame =
          Number.parseFloat(style.paddingTop) +
          Number.parseFloat(style.paddingBottom) +
          Number.parseFloat(style.borderTopWidth) +
          Number.parseFloat(style.borderBottomWidth);
        return el.getBoundingClientRect().height <= line + frame + 1;
      });
    try {
      for (const lang of ["en", "fr"]) {
        await language.selectOption(lang);
        await page.waitForFunction((l) => document.documentElement.lang === l, lang);
        await field.evaluate((el) => el.blur());
        expect(await field.inputValue()).toBe("");
        await until(`one line in ${lang}`, oneLine);
        // Wider than it was (240 px): the room the bar leaves it.
        expect((await field.boundingBox())?.width ?? 0).toBeGreaterThan(320);
      }
      // On a phone, the bar fits the screen: the field gives way rather than push the button out.
      await page.setViewportSize({ width: 375, height: 800 });
      await until("the bar within the screen", async () =>
        page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      );
    } finally {
      await page.setViewportSize({ width: 1440, height: 900 });
      await language.selectOption("en");
      await page.waitForFunction(() => document.documentElement.lang === "en");
    }
  });
});

describe("history", () => {
  test("stepping back shows the board as it was, read-only, and comes back", async () => {
    const live = await page.locator("g.card").count();
    await openHistory();
    expect(await page.locator(".history-label").textContent()).toStartWith("Live · ");
    // The present on top, marked as the moment shown.
    expect(await page.locator('.history-list [aria-current="step"]').textContent()).toStartWith("● Live");

    // A moment of the list shows the board as that event left it: its creation, then one per card.
    await page.locator(".history-list .moment", { hasText: /Claude adds E1 / }).click();
    await page.locator(".banner").waitFor({ state: "visible" });
    expect(await page.locator("g.card").count()).toBe(3);
    expect(await page.locator(".history-label").textContent()).toMatch(/^4 \/ \d+ · .*Claude adds E1/);
    expect(await paletteType("Event").isDisabled()).toBe(true);
    expect(await page.locator(".board-menu button.remove-board").isDisabled()).toBe(true);
    await shot("06-history");

    // The keyboard goes on from there: ↑ is a newer moment.
    await page.locator('.history-list [aria-current="step"]').press("ArrowUp");
    await page.waitForFunction(() =>
      document.querySelector(".history-label")?.textContent?.startsWith("5 / "),
    );
    expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-current"))).toBe("step");

    await page.locator(".banner button").click();
    await page.locator(".banner").waitFor({ state: "hidden" });
    expect(await page.locator("g.card").count()).toBe(live);
  });

  test("the arrows and the slider stop at the events of the board on screen, or at every event when asked", async () => {
    await openHistory();
    const scope = page.getByRole("combobox", { name: "The history steps through" });
    const back = page.locator(".history button", { hasText: "◄" });
    const forward = page.locator(".history button", { hasText: "►" });
    const reads = (what: RegExp): Promise<void> =>
      until(`the history reads ${what}`, async () =>
        what.test((await page.locator(".history-label").textContent()) ?? ""),
      );
    const [asked, issued, signed] = await agent(
      [
        'board new "Devis" --id devis',
        'board new "Facture" --id facture',
        'add event "Devis demandé" --col 1 --board devis',
        'add event "Facture émise" --col 1 --board facture',
        'add event "Devis signé" --col 2 --board devis',
        'add event "Facture payée" --col 2 --board facture',
      ].join("\n"),
    );
    await page.locator(".board-picker select").selectOption("devis");
    await card(signed).waitFor();
    // Every event of the journal is a stop, but its version, which changed no board (T464), and a card a
    // diagram going Snap kept where it was drawn: counted here from the journal, apart from the page's code.
    const { seq } = await workspace();
    const { events } = (await (await fetch(`${running.url}/api/history?upTo=${seq}`)).json()) as {
      events: Recorded[];
    };
    const all = events.filter(
      (e) => e.event !== "JournalVersioned" && !(e.event === "ElementPlaced" && e.drawn),
    ).length;

    // This board, by default: one step back is its previous event, not the other board's.
    expect(await scope.inputValue()).toBe("board");
    expect(await scope.locator("option").allTextContents()).toEqual(["This board", "Everything"]);
    await reads(/^Live · 3 events$/);
    await back.click();
    await reads(new RegExp(`^2 / 3 · .*Claude adds ${asked} “Devis demandé”$`));
    expect(await page.locator("g.card").count()).toBe(1);
    await back.click();
    await reads(/^1 \/ 3 · .*Claude creates the board “Devis”$/);
    // The board's history starts at its creation: no earlier moment would show it.
    await back.click();
    await Bun.sleep(150);
    expect(await page.locator(".history-label").textContent()).toStartWith("1 / 3 · ");
    expect(await page.title()).toBe("Devis · Sideco");
    await page.locator(".banner button").click();
    await reads(/^Live · 3 events$/);
    await page.locator('.history-list [aria-current="step"]').press("ArrowDown");
    await reads(/^2 \/ 3 · /);
    await page.locator(".banner button").click();

    // Everything: the same step back is the journal's very previous event.
    await scope.selectOption("everything");
    await reads(new RegExp(`^Live · ${all} events$`));
    await back.click();
    await reads(new RegExp(`^${all - 1} / ${all} · .*Claude adds ${signed} “Devis signé”$`));
    expect(await page.locator("g.card").count()).toBe(2);
    await back.click();
    await reads(new RegExp(`^${all - 2} / ${all} · .*Claude adds ${issued} “Facture émise”$`));

    // Back to this board from a moment that is not one of its events: the board is as its latest
    // event left it, and a step goes to its nearest event that way.
    await scope.selectOption("board");
    await reads(new RegExp(`^2 / 3 · .*Claude adds ${asked} “Devis demandé”$`));
    await forward.click();
    await reads(/^Live · 3 events$/);
    await page.locator(".banner").waitFor({ state: "hidden" });

    await page.locator(".board-picker select").selectOption("commande");
    await card("E1").waitFor();
  });
});

describe("other workshops", () => {
  // The task the sprint's tests move about.
  let write = "";

  test("kanban: dragging a task to another column tells the agent which lane", async () => {
    const [plug, written, mockup, blocker] = await agent(
      [
        'board new "Sprint 12" --format kanban --id sprint',
        'add task "Brancher le paiement" --lane todo',
        'add task "Écrire les tests" --lane todo',
        'add task "Maquette" --lane doing',
        'add blocker "Clé API manquante" --lane doing',
      ].join("\n"),
    );
    // The human stays on their board; a line says a new one exists.
    // Another message may still be up: wait for this one, not for any.
    await page.locator(".toast", { hasText: "Claude created the board “Sprint 12”" }).waitFor();
    expect(page.url()).toEndWith("#/b/commande");
    await page.locator(".board-picker select").selectOption("sprint");
    write = written;
    await card(mockup).waitFor();
    expect(await page.locator(".palette h2").textContent()).toBe("Kanban");
    // A board that asks its own question: the palette says it, not the workshop's.
    await agent('purpose "Qu\'est-ce qui bloque le sprint ?" --board sprint');
    await page.locator(".palette .purpose", { hasText: "Qu'est-ce qui bloque le sprint ?" }).waitFor();

    const doing = await centre(blocker);
    await dragTo(plug, doing.x, doing.y + 120);
    await until("the task is in progress", async () => (await elementOf("sprint", plug))?.lane === "doing");
    expect(await pending()).toContain(`→ ${plug} moved lane todo → doing`);
    await settled(plug);
    await shot("07-kanban");
  });

  test("kanban: a double-click on the name of a column renames it for this board", async () => {
    const name = page.locator(".lane-label", { hasText: "Doing" });
    await name.dblclick();
    const editor = page.locator(".card-editor");
    await editor.waitFor();
    expect(await editor.inputValue()).toBe("Doing");
    await editor.fill("À valider");
    await editor.press("Enter");
    await page.locator(".lane-label", { hasText: "À valider" }).waitFor();
    expect(await pending()).toContain('~ lane doing named "À valider"');
    await shot("23-lane-renamed");
  });

  test("kanban: Mark done takes a task to the last lane, D to the lane before; the lane says it, not a tick", async () => {
    await card(write).click();
    // Out of the way under ⋯: the toolbar shows the actions taken most, once painted after the click.
    const tools = page.locator(".card-tools");
    await until("the toolbar painted", async () => (await tools.locator(":scope > button").count()) > 0);
    expect(await tools.locator(":scope > button").allTextContents()).toEqual([
      "Rename",
      "Detail",
      "Note for Claude",
    ]);
    // Each is a drawing, not a word: the bar is narrower than its card (S329). The word and its key are
    // in the tooltip, and the word is what a screen reader hears.
    const wide = async (locator: ReturnType<typeof page.locator>) =>
      (await locator.boundingBox())?.width ?? 0;
    expect(await wide(tools)).toBeLessThan(await wide(card(write)));
    expect(await tools.locator(":scope > button svg").count()).toBe(3);
    expect(await tools.getByRole("button", { name: "Rename", exact: true }).getAttribute("title")).toBe(
      "Rename (Enter)",
    );
    expect(await tools.getByRole("button", { name: "Note for Claude" }).getAttribute("title")).toBe(
      "Note for Claude (N)",
    );
    expect(await tools.locator("button", { hasText: "Mark done" }).isVisible()).toBe(false);
    await tools.locator("summary").click();
    expect(await tools.locator(".menu-items button").allTextContents()).toEqual([
      "Link",
      "Add a linked card",
      "Mark done",
      "Remove",
    ]);
    await tools.locator(".menu-items button", { hasText: "Mark done" }).click();
    await until(
      "the list closed",
      async () => (await tools.locator("details.card-more").getAttribute("open")) === null,
    );
    await until("the task is in Done", async () => (await elementOf("sprint", write))?.lane === "done");
    expect(await pending()).toContain(`→ ${write} moved lane todo → done`);
    expect(await card(write).locator(".card-done").count()).toBe(0);
    await page.locator(".card-tools button", { hasText: "Not done" }).waitFor({ state: "attached" });
    await shot("21-done");

    await card(write).focus();
    await page.keyboard.press("d");
    await until("the task is in À valider", async () => (await elementOf("sprint", write))?.lane === "doing");
    await page.locator(".spoken", { hasText: "À valider" }).waitFor({ state: "attached" });
  });

  test("the card toolbar leaves the board to the panel: it hides when the keyboard goes there, and comes back with the card", async () => {
    const tools = page.locator(".card-tools");
    await card(write).click();
    await tools.waitFor();
    await page.locator("#tab-history").click();
    await tools.waitFor({ state: "hidden" });
    await card(write).click();
    await tools.waitFor();
    await page.keyboard.press("Escape");
  });

  test("a click beside the drawing lets the card go; the panels and the controls keep it", async () => {
    const chosen = async () => ((await card(write).getAttribute("class")) ?? "").includes("is-selected");
    const choose = async () => {
      await card(write).click();
      await until("the card is chosen", chosen);
    };
    const letGo = async (what: string) => until(`${what} lets the card go`, async () => !(await chosen()));
    // The stage under the drawing.
    const board = await page.locator(".sideco-board").boundingBox();
    const stage = await page.locator(".canvas").boundingBox();
    if (!board || !stage) throw new Error("no board on screen");
    expect(stage.y + stage.height).toBeGreaterThan(board.y + board.height + 20);
    await choose();
    await page.mouse.click(stage.x + stage.width / 2, stage.y + stage.height - 10);
    await letGo("the stage");
    // The bare header and footer.
    await choose();
    // The brand is a link home now (T90): the header's bare corner.
    await page.locator("header.top").click({ position: { x: 2, y: 2 } });
    await letGo("the header");
    await choose();
    await page.locator("footer.bottom").click({ position: { x: 4, y: 4 } });
    await letGo("the footer");
    // The panels, the bare one included, and the controls work on the card: they keep it.
    await choose();
    await page.locator("#tab-history").click();
    await page.locator("aside.left").click({ position: { x: 8, y: 300 } });
    await page.locator(".zoom button").last().click();
    await page.locator(".zoom button").first().click();
    expect(await chosen()).toBe(true);
    await page.keyboard.press("Escape");
  });

  test("with cards all around it, the card toolbar never covers the card chosen", async () => {
    const lane = (name: string, n: number) =>
      Array.from({ length: n }, (_, k) => `add task "${name} ${k + 1}" --lane ${name}`);
    const made = await agent(
      [
        'board new "Serré" --format kanban --id serre-tools',
        ...lane("todo", 5),
        ...lane("doing", 5),
        ...lane("done", 5),
      ].join("\n"),
    );
    await page.locator(".board-picker select").selectOption("serre-tools");
    // The third of the middle lane: a card above, one under, a lane on each side.
    const middle = made[7];
    await card(middle).click();
    const tools = page.locator(".card-tools");
    await tools.waitFor();
    const [bar, chosen] = [await tools.boundingBox(), await card(middle).boundingBox()];
    if (!bar || !chosen) throw new Error("drawn");
    const covers =
      bar.x < chosen.x + chosen.width &&
      bar.x + bar.width > chosen.x &&
      bar.y < chosen.y + chosen.height &&
      bar.y + bar.height > chosen.y;
    expect(covers).toBe(false);
    await page.keyboard.press("Escape");
  });

  test("flow: a step added while another is selected is linked to it", async () => {
    const [, , ship] = await agent(
      [
        'board new "Livraison" --format flow --id livraison',
        'add step "Recevoir la commande" --alias recevoir',
        'add decision "En stock ?" --from @recevoir --alias stock',
        'add step "Expédier" --from @stock --edge "oui"',
        'add outcome "Commande annulée" --from @stock --edge "non"',
      ].join("\n"),
    );
    await page.locator(".board-picker select").selectOption("livraison");
    await card(ship).waitFor();
    await card(ship).click();
    await page.waitForFunction(
      (id) =>
        document.querySelector(".palette .how")?.textContent === `The new card will be linked to ${id}.`,
      ship,
    );
    const delivered = mint(await workspace(), "O");
    await paletteType("Outcome").click();
    await typeInEditor("Colis livré");
    await card(delivered).waitFor();
    const board = (await workspace()).boards.find((b) => b.id === "livraison");
    expect(board?.edges.some((e) => e.src === ship && e.dst === delivered)).toBe(true);
    await shot("08-flow");
  });

  test("c4 containers: the palette offers a container and a database, each under its two letters (T413)", async () => {
    const [person] = await agent(
      'board new "Conteneurs" --format c4-container --id conteneurs\nadd person "Client"',
    );
    await page.locator(".board-picker select").selectOption("conteneurs");
    await card(person).waitFor();
    await card(person).click();
    await paletteType("Container").click();
    await typeInEditor("API");
    await card("CT1").waitFor();
    expect(await paletteType("Database").isVisible()).toBe(true);
    const board = (await workspace()).boards.find((b) => b.id === "conteneurs");
    expect(board?.edges.some((e) => e.src === person && e.dst === "CT1")).toBe(true);
    await agent("board rm conteneurs");
    await leftBoard("conteneurs");
  });

  test("c4: a person is a silhouette, a database a cylinder, an external system grey (T445)", async () => {
    const [person, api, base, external] = await agent(
      [
        'board new "Formes" --format c4-container --id formes-c4',
        'add person "Client" --alias client',
        'add container "API" --alias api --from @client --edge "appelle"',
        'add database "Commandes" --from @api --edge "lit et écrit"',
        'add external "Stripe" --from @api --edge "encaisse via"',
      ].join("\n"),
    );
    await page.locator(".board-picker select").selectOption("formes-c4");
    await card(external).waitFor();
    const drawn = (id: string) =>
      card(id)
        .locator(".card-shape")
        .evaluate((el) => ({
          tag: el.tagName,
          shaded: el.classList.contains("is-shaded"),
          fill: getComputedStyle(el).fill,
        }));
    const [who, store, outside, box] = await Promise.all([person, base, external, api].map(drawn));
    expect([who?.tag, store?.tag, outside?.tag, box?.tag]).toEqual(["path", "path", "rect", "rect"]);
    expect(outside?.shaded).toBe(true);
    // Grey, not the page: the shade is drawn, not only declared.
    expect(outside?.fill).not.toBe(box?.fill);
    expect(await page.locator(".palette .swatch.shape-cylinder").count()).toBe(1);
    await agent("board rm formes-c4");
    await leftBoard("formes-c4");
  });

  test("c4: a system goes round its containers, chosen and noted by its head, open inside (T485)", async () => {
    const [, shop, siteId] = await agent(
      [
        'board new "Cadre" --format c4-container --id cadre-c4',
        'add person "Client" --alias client',
        'add system "Boutique" --alias shop',
        'add container "Site" --alias site --from @client --edge "visite"',
        'add container "API" --alias api --from @site --edge "appelle"',
        "attach @site @shop",
        "attach @api @shop",
        'note "Qui l\'héberge ?" --on @shop',
      ].join("\n"),
    );
    await page.locator(".board-picker select").selectOption("cadre-c4");
    await card(shop).locator(".card-frame").waitFor();
    expect(await card(shop).locator(".card-notes").count()).toBe(1);
    const frame = await card(shop).locator(".card-frame").boundingBox();
    const site = await card(siteId).boundingBox();
    if (!frame || !site) throw new Error("the frame or its card is not drawn");
    expect(site.y).toBeGreaterThan(frame.y);
    expect(site.y + site.height).toBeLessThan(frame.y + frame.height);
    // Inside, between its cards, the frame takes no pointer: what is under it does.
    const under = await page.evaluate(
      ([x, y]) =>
        document
          .elementFromPoint(x ?? 0, y ?? 0)
          ?.closest("g.card")
          ?.getAttribute("data-id") ?? "",
      [frame.x + 6, frame.y + frame.height - 6],
    );
    expect(under).not.toBe(shop);
    await card(shop)
      .locator(".card-frame-head")
      .click({ position: { x: 60, y: 30 } });
    await until(
      "the frame is chosen",
      async () => (await card(shop).getAttribute("class"))?.includes("is-selected") === true,
    );
    await agent("board rm cadre-c4");
    await leftBoard("cadre-c4");
  });

  test("c4: a card let go in a frame is attached to it; the frame dragged by its head carries its cards (T488)", async () => {
    const [, shop, siteId, , dbId] = await agent(
      [
        'board new "Gestes" --format c4-container --id cadre-t488',
        'add person "Client" --alias client',
        'add system "Boutique" --alias shop',
        'add container "Site" --alias site --from @client --edge "visite"',
        'add container "API" --alias api --from @site --edge "appelle"',
        'add database "Commandes" --alias db',
        "attach @site @shop",
        "attach @api @shop",
      ].join("\n"),
    );
    await page.locator(".board-picker select").selectOption("cadre-t488");
    await card(shop).locator(".card-frame").waitFor();
    const parentOf = async (id: string) =>
      (await workspace()).boards.find((b) => b.id === "cadre-t488")?.elements.find((e) => e.id === id)
        ?.parent;
    // The database let go inside the frame, under its site: attached, in one gesture.
    const site = await settled(siteId);
    await dragTo(dbId, site.x + site.width / 2, site.y + site.height + 40);
    await until("the database is in the frame", async () => (await parentOf(dbId)) === shop);
    // The frame carried by its head: its cards go with it.
    const before = await settled(siteId);
    const head = await card(shop).locator(".card-frame-head").boundingBox();
    if (!head) throw new Error("no head");
    await page.mouse.move(head.x + 40, head.y + head.height / 2);
    await page.mouse.down();
    await page.mouse.move(head.x + 160, head.y + head.height / 2 + 30, { steps: 12 });
    // Still in the hand, its cards already go with it (T492).
    const carrying = await card(siteId).boundingBox();
    expect(
      carrying && Math.abs(carrying.x - before.x - 120) < 4 && Math.abs(carrying.y - before.y - 30) < 4,
    ).toBe(true);
    await page.mouse.up();
    await until("the site went with its frame", async () => {
      const now = await card(siteId).boundingBox();
      return now !== null && Math.abs(now.x - before.x - 120) < 4 && Math.abs(now.y - before.y - 30) < 4;
    });
    // Chosen by its head, Shift and an arrow carry the frame with its cards, as the mouse does.
    const moved = await settled(siteId);
    await card(shop)
      .locator(".card-frame-head")
      .click({ position: { x: 40, y: 20 } });
    await page.keyboard.press("Shift+ArrowRight");
    await until("the site went right with its frame", async () => {
      const now = await card(siteId).boundingBox();
      return now !== null && now.x > moved.x + 8;
    });
    // Let go out of the frame, a card is detached.
    await dragTo(dbId, 40, 40);
    await until("the database is out", async () => (await parentOf(dbId)) === undefined);
    await agent("board rm cadre-t488");
    await leftBoard("cadre-t488");
  });

  test("impact / effort: four lanes say the impact and the effort they stand for, and a drag re-sorts", async () => {
    const [insert, , canvas] = await agent(
      [
        'board new "Priorités" --format impact-effort --id priorites',
        'add item "Insérer une colonne" --lane quick',
        'add item "Icône du type" --lane quick',
        'add item "Canevas libre" --lane fill',
      ].join("\n"),
    );
    await page.locator(".board-picker select").selectOption("priorites");
    await card(canvas).waitFor();
    expect(await page.locator(".palette h2").textContent()).toBe("Impact / Effort");
    expect(await page.locator(".lane-label").allTextContents()).toEqual([
      "Quick wins",
      "Big bets",
      "Fill-ins",
      "Avoid",
    ]);
    expect(await page.locator(".lane-hint").allTextContents()).toEqual([
      "High impact · low effort",
      "High impact · high effort",
      "Low impact · low effort",
      "Low impact · high effort",
    ]);

    // The plan is two cells by two: the low-impact cell sits under the quick wins, the big bets beside them.
    const quick = await centre(insert);
    const fill = await centre(canvas);
    expect(fill.y).toBeGreaterThan(quick.y + 100);
    expect(await page.locator(".axis-label").allTextContents()).toEqual(["Impact →", "Effort →"]);
    const bets = await page.locator(".band-lane .lane-label", { hasText: "Big bets" }).boundingBox();
    if (!bets) throw new Error("no Big bets cell");
    await dragTo(canvas, bets.x + 100, quick.y);
    await until("the item is a big bet", async () => (await elementOf("priorites", canvas))?.lane === "bet");
    expect(await pending()).toContain(`→ ${canvas} moved lane fill → bet`);
    await settled(canvas);
    await shot("19-impact-effort");

    // Each axis names its two ends; zoomed in and scrolled sideways, a cell keeps its name in sight.
    expect(await page.locator(".axis-bound").allTextContents()).toEqual(["low", "high", "low", "high"]);
    const zoomIn = page.getByRole("button", { name: "Zoom in" });
    const zoomOut = page.getByRole("button", { name: "Zoom out" });
    for (let i = 0; i < 4; i++) await zoomIn.click();
    const scroller = page.locator(".canvas-scroll");
    const quickName = page.locator(".lane-label", { hasText: "Quick wins" });
    const quickCell = page.locator(".band-lane .lane-bg").first();
    const frameLeft = (await scroller.boundingBox())?.x ?? 0;
    const cellLeft = (await quickCell.boundingBox())?.x ?? 0;
    await scroller.evaluate(
      (el, by) => {
        el.scrollLeft += by;
      },
      cellLeft - frameLeft + 120,
    );
    // The cell's left edge is out of sight; its name is not.
    await until(
      "the cell scrolled past its left edge",
      async () => ((await quickCell.boundingBox())?.x ?? 0) < frameLeft,
    );
    await until("the name of the cell followed the scroll", async () => {
      const at = await quickName.boundingBox();
      return at !== null && at.x >= frameLeft;
    });
    await shot("48-impact-effort-scrolled");
    for (let i = 0; i < 4; i++) await zoomOut.click();
  });

  test("a new board from the page: pick a workshop, name it, start", async () => {
    await page.locator(".board-menu summary").click();
    await page.locator(".board-menu .menu-items button", { hasText: "New board…" }).click();
    await page.locator("dialog.new-board").waitFor({ state: "visible" });
    await page.locator('dialog.new-board input[name="title"]').fill("Rétro sprint 12");
    await page.locator("dialog.new-board label.choice", { hasText: "Retrospective" }).click();
    await shot("09-new-board");
    await page.locator("dialog.new-board button[type=submit]").click();
    await page.waitForFunction(() => location.hash === "#/b/retro-sprint-12");
    // The address changes before the palette is drawn again: wait for it rather than read the board before.
    await page.locator(".palette h2", { hasText: "Retrospective" }).waitFor();
    expect(await page.locator(".palette h2").textContent()).toBe("Retrospective");

    const point = mint(await workspace(), "Q");
    await paletteType("Observation").click();
    await typeInEditor("Les revues sont rapides");
    await card(point).waitFor();
    expect((await workspace()).boards.find((b) => b.id === "retro-sprint-12")?.elements[0]).toMatchObject({
      id: point,
      lane: "went-well",
    });

    // An action from the palette lands in Try; one made from a point is linked from it.
    const action = mint(await workspace(), "T");
    await paletteType("Action").click();
    await typeInEditor("Garder des revues courtes");
    await card(action).waitFor();
    expect((await elementOf("retro-sprint-12", action))?.lane).toBe("try");
    const made = mint(await workspace(), "T");
    await card(point).click();
    await page.locator(".card-tools button", { hasText: "Make an action of it" }).click();
    await typeInEditor("Revue à deux");
    await card(made).waitFor();
    const retro = (await workspace()).boards.find((b) => b.id === "retro-sprint-12");
    expect(retro?.elements.find((e) => e.id === made)?.lane).toBe("try");
    expect(retro?.edges).toContainEqual(expect.objectContaining({ src: point, dst: made }));
    await settled(made);
    await shot("47-retro-action");
  });

  test("a board's title and question are changed from the page (T289, T290)", async () => {
    await page.locator(".board-menu summary").click();
    await page.locator(".board-menu .menu-items button", { hasText: "Title, question and folder…" }).click();
    const sheet = page.locator("dialog.board-sheet");
    await sheet.waitFor({ state: "visible" });
    expect(await sheet.locator('input[name="title"]').inputValue()).toBe("Rétro sprint 12");
    await sheet.locator('input[name="title"]').fill("Rétro sprint 13");
    await sheet.locator('textarea[name="purpose"]').fill("Qu'a-t-on appris du sprint ?");
    await sheet.locator("button[type=submit]").click();
    await page.locator(".palette .purpose", { hasText: "Qu'a-t-on appris du sprint ?" }).waitFor();
    expect((await workspace()).boards.find((b) => b.id === "retro-sprint-12")).toMatchObject({
      title: "Rétro sprint 13",
      purpose: "Qu'a-t-on appris du sprint ?",
    });

    // A double-click on the question opens the same sheet, at the question; emptied, the workshop's comes back.
    await page.locator(".palette .purpose").dblclick();
    await sheet.waitFor({ state: "visible" });
    expect(await page.evaluate(() => document.activeElement?.getAttribute("name"))).toBe("purpose");
    await sheet.locator('textarea[name="purpose"]').fill("");
    await sheet.locator("button[type=submit]").click();
    await sheet.waitFor({ state: "hidden" });
    expect((await workspace()).boards.find((b) => b.id === "retro-sprint-12")?.purpose).toBeUndefined();
  });
});

describe("keeping the model", () => {
  test("the export menu downloads a design note that carries the diagram", async () => {
    await page.locator(".board-picker select").selectOption("commande");
    await card("E1").waitFor();
    await page.locator(".board-menu summary").click();
    await shot("53-board-menu");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator(".menu-items button", { hasText: "Markdown" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("commande.md");
    const note = readFileSync(await download.path(), "utf8");
    expect(note).toStartWith("# Passage de commande");
    expect(note).toContain("```mermaid");
    expect(note).toContain("Commande validée");
  });

  test("the export menu's html page takes in the images the board cites; one not found keeps its link, said (T440)", async () => {
    const kept = `${"c".repeat(64)}.png`;
    const lost = `${"d".repeat(64)}.png`;
    // A pixel kept beside the journal, as a paste keeps it (T345).
    const pixel = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
      "base64",
    );
    mkdirSync(join(dataDir(root), "files"), { recursive: true });
    writeFileSync(join(dataDir(root), "files", kept), pixel);
    const before = problems.length;
    await agent(
      `board new "Captures" --format kanban --id captures-html\nadd task "Écran" --lane todo --detail "Voir ![écran](files/${kept}) et ![perdu](files/${lost})."`,
    );
    await page.locator(".board-picker select").selectOption("captures-html");
    await page.locator("g.card").first().waitFor();
    await page.locator(".board-menu summary").click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator(".menu-items button", { hasText: "Standalone HTML page" }).click(),
    ]);
    const html = readFileSync(await download.path(), "utf8");
    expect(html).toContain(`<img alt="écran" src="data:image/png;base64,${pixel.toString("base64")}">`);
    expect(html).toContain(`![perdu](files/${lost})`);
    await page
      .locator(".toast", { hasText: "An image cited was not found: its link is left as it is" })
      .waitFor();
    // The image not kept was asked for, and the browser says so: that one is no problem of the page.
    const asked = problems.splice(before).filter((p) => !p.includes("status of 404"));
    problems.push(...asked);
    await agent("board rm captures-html");
    await leftBoard("captures-html");
    // Back on the board the tests after this one read, where the suite has it.
    if ((await page.locator(".board-picker select option[value='commande']").count()) > 0) {
      await page.locator(".board-picker select").selectOption("commande");
      await card("E1").waitFor();
    }
  });

  test("a reload rebuilds the same board from the journal", async () => {
    const before = await page.locator("g.card").count();
    await page.reload();
    await card("E1").waitFor();
    // History replayed is not news: the page stays on its board and nothing pulses.
    expect(page.url()).toEndWith("#/b/commande");
    // The cards are painted one board at a time: count once they are all back.
    await until("every card is back", async () => (await page.locator("g.card").count()) === before);
    expect(await page.locator("g.card.is-fresh").count()).toBe(0);
    expect(await card("E1").textContent()).toContain("Commande validée");
  });
});

describe("the reader's language", () => {
  const language = () => page.locator("select.language");

  test("the page opens in English, and says so to the browser", async () => {
    expect(await page.evaluate(() => document.documentElement.lang)).toBe("en");
    expect(await language().inputValue()).toBe("en");
    expect(await language().locator("option").allTextContents()).toEqual(["English", "Français"]);
    expect(await page.locator(".pass button.primary").textContent()).toBe("Send to Claude");
    expect(await page.locator("g.card[data-id='E1'] title").textContent()).toMatch(/^E1 · Event · added by /);
  });

  test("choosing French turns the whole page, the drawing and the exports to French, and it sticks", async () => {
    await language().selectOption("fr");
    await page.waitForFunction(() => document.documentElement.lang === "fr");
    await card("E1").waitFor();
    expect(page.url()).toEndWith("#/b/commande");
    expect(await page.locator(".pass button.primary").textContent()).toBe("Envoyer à Claude");
    expect(await page.locator(".palette h2").textContent()).toBe("Event Storming");
    expect(await paletteType("Événement").count()).toBe(1);
    await openHistory();
    expect(await page.locator(".history-label").textContent()).toStartWith("En direct · ");
    expect(await page.locator(".history select option").allTextContents()).toEqual(["Ce tableau", "Tout"]);
    expect(await page.locator("g.card[data-id='E1'] title").textContent()).toMatch(
      /^E1 · Événement · ajouté par /,
    );
    // What the user wrote is theirs: it is never translated.
    expect(await card("E1").textContent()).toContain("Commande validée");

    await page.locator(".board-menu summary").click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator(".menu-items button", { hasText: "Markdown" }).click(),
    ]);
    expect(readFileSync(await download.path(), "utf8")).toContain("## Cartes\n");

    await page.reload();
    await card("E1").waitFor();
    expect(await page.evaluate(() => document.documentElement.lang)).toBe("fr");
    await shot("09b-french");
  });

  test("and back to English", async () => {
    await language().selectOption("en");
    await page.waitForFunction(() => document.documentElement.lang === "en");
    await card("E1").waitFor();
    expect(await page.locator(".pass button.primary").textContent()).toBe("Send to Claude");
  });
});

describe("taking a gesture back", () => {
  const BOARD = "retour";
  const undo = () => page.locator(".undo button").first();
  const redo = () => page.locator(".undo button").last();
  const labelOf = async (id: string): Promise<string | undefined> => (await elementOf(BOARD, id))?.label;
  /** The page offers only what it has been told: wait for it, as a hand on the keyboard would. */
  const offered = (button: ReturnType<typeof undo>): Promise<void> =>
    until("the page offers it", async () => !(await button.isDisabled()));

  let [placed, reserved] = ["", ""];

  test("Undo and Redo are offered once the human has done something, and only then", async () => {
    [placed, reserved] = await agent(
      `board new "Retour" --id ${BOARD}\nadd event "Commande passée" --col 1 --alias a\nadd event "Stock réservé" --col 2 --alias b\nlink @a @b`,
    );
    await page.locator(".board-picker select").selectOption(BOARD);
    // Wait for this card's label, not for any card.
    await card(placed).getByText("Commande passée").waitFor();
    expect(await undo().getAttribute("aria-label")).toStartWith("Undo");
    expect(await undo().isDisabled()).toBe(true);
    expect(await redo().isDisabled()).toBe(true);

    await card(placed).dblclick();
    await typeInEditor("Validée");
    await until("the rename reached the journal", async () => (await labelOf(placed)) === "Validée");
    await until("Undo is offered", async () => !(await undo().isDisabled()));
    await shot("13-undo");

    await undo().click();
    await until("the label is back", async () => (await labelOf(placed)) === "Commande passée");
    await card(placed).getByText("Commande passée").waitFor();
    await until("Redo is offered", async () => !(await redo().isDisabled()));
    expect(await undo().isDisabled()).toBe(true);
    await redo().click();
    await until("the rename is back", async () => (await labelOf(placed)) === "Validée");
  });

  test("the keyboard does the same, and leaves a text being typed alone", async () => {
    await offered(undo());
    await page.keyboard.press("Control+z");
    await until("Ctrl+Z took the rename back", async () => (await labelOf(placed)) === "Commande passée");
    await offered(redo());
    await page.keyboard.press("Control+Shift+z");
    await until("Ctrl+Shift+Z put it back", async () => (await labelOf(placed)) === "Validée");

    await card(reserved).dblclick();
    const editor = page.locator("textarea.card-editor");
    await editor.waitFor({ state: "visible" });
    const before = (await workspace()).seq;
    await editor.press("Control+z");
    await Bun.sleep(150);
    expect((await workspace()).seq).toBe(before);
    await editor.press("Escape");
  });

  test("a removed card comes back under its id, with its link", async () => {
    await card(reserved).focus();
    await page.keyboard.press("Delete");
    await until("the card is gone", async () => (await elementOf(BOARD, reserved)) === undefined);
    await card(reserved).waitFor({ state: "detached" });
    await page.keyboard.press("Control+z");
    await until("the card is back", async () => (await elementOf(BOARD, reserved))?.by === "agent");
    await card(reserved).waitFor();
    const board = (await workspace()).boards.find((b) => b.id === BOARD);
    expect(board?.edges.map((e) => `${e.src}>${e.dst}`)).toEqual([`${placed}>${reserved}`]);
  });

  test("a removed board is offered back at once, and comes back whole", async () => {
    const sheet = page.locator("dialog.remove-board");
    await page.locator(".board-menu summary").click();
    await page.locator(".board-menu button.remove-board").click();
    expect(await sheet.locator("p").textContent()).toContain("Undo brings it back");
    await sheet.locator("button.danger").click();
    await until("the board is gone", async () => !(await workspace()).boards.some((b) => b.id === BOARD));

    const offer = page.locator(".toast button");
    await offer.waitFor();
    expect(await page.locator(".toast").textContent()).toContain("Board “Retour” removed");
    await shot("14-undo-removed-board");
    await offer.click();
    await until("the board is back", async () => (await workspace()).boards.some((b) => b.id === BOARD));
    await until("the page shows it again", async () => page.url().endsWith(`#/b/${BOARD}`));
    await card(reserved).waitFor();
    expect(await labelOf(placed)).toBe("Validée");

    // Net of the back-and-forth, Claude is told one thing: the rename that stands.
    const told = await pending();
    expect(told).toContain(`~ ${placed} renamed "Commande passée" → "Validée"`);
    expect(told).not.toContain("removed");
    expect(told).not.toContain("restored");
  });
});

describe("talking it through, note by note", () => {
  const BOARD = "fil";
  const thread = (id: string) => page.locator(`.notes .thread[data-thread="${id}"]`);
  const said = (id: string) => thread(id).locator(".thread-notes > li");
  /** A thread's notes as the companion holds them: its opening note and its replies. */
  const notesOf = async (id: string) =>
    ((await workspace()).boards.find((b) => b.id === BOARD)?.notes ?? []).filter(
      (n) => n.id === id || n.thread === id,
    );
  const replyField = (id: string) => thread(id).locator(".thread-reply [name^=reply-]");
  const badge = (id: string) => card(id).locator(".card-notes text");
  // The cards and the two notes Claude starts with; the human's answer, once given.
  let [placed, reserved, asked, rest, answer] = ["", "", "", "", ""];

  test("a note says which card it is about, who wrote it and who is waited for", async () => {
    [placed, reserved, asked, rest] = await agent(
      `board new "Fil" --id ${BOARD}\nadd event "Commande passée" --col 1\nadd event "Stock réservé" --col 2 --alias b\nnote "Qui réserve ?" --on @b\nnote "Et le **reste**, voir \`src/web/markdown.ts\` ?"`,
    );
    await page.locator(".board-picker select").selectOption(BOARD);
    await thread(asked).waitFor({ state: "attached" });
    // Already there when the board was shown and waiting for the reader, they open their tab, which says so (T539):
    // no tab has been clicked on this page since its reload above, so the tab is still the page's to choose.
    const tab = page.locator("#tab-notes");
    expect(await tab.getAttribute("aria-selected")).toBe("true");
    expect(await tab.locator(".tab-count").textContent()).toBe("2");
    expect(await tab.locator(".tab-count").getAttribute("class")).toContain("is-yours");
    expect(await tab.getAttribute("aria-label")).toBe("Notes: 2 open, 2 awaiting your answer");
    await tab.click();
    await thread(asked).waitFor();
    expect(await page.locator(".notes h2").textContent()).toBe("Open notes (2)");
    expect(await thread(asked).locator(".thread-on").textContent()).toBe(`${reserved} · Stock réservé`);
    // The card a note is about says so in its name, as its badge does to the eye.
    expect(await card(reserved).getAttribute("aria-label")).toContain(" · 1 open note");
    expect(await card(placed).getAttribute("aria-label")).not.toContain("open note");
    await openThread(rest);
    expect(await thread(rest).locator(".thread-on").textContent()).toBe("Whole board");
    // A note reads its small markdown as a detail does (T335): bold, code, a file of the repository.
    expect(await said(rest).locator(".thread-text strong").textContent()).toBe("reste");
    expect(await said(rest).locator(".thread-text a.file-link code").textContent()).toBe(
      "src/web/markdown.ts",
    );
    await openThread(asked);
    expect(await said(asked).locator(".thread-author").textContent()).toBe("Claude");
    // The id Claude uses in the terminal is on the message it names.
    expect(await said(asked).locator(".thread-id").textContent()).toBe(asked);
    expect(await said(asked).locator("p").textContent()).toBe("Qui réserve ?");
    expect(await thread(asked).locator(".thread-waits").textContent()).toBe("Awaits your answer");
    expect(await badge(reserved).textContent()).toBe("1");
  });

  test("the human answers in the thread, and Claude is told which note the answer is to", async () => {
    // Several lines in one answer: Shift+Enter breaks the line, Enter sends.
    answer = mint(await workspace(), "N");
    await openThread(asked);
    await replyField(asked).fill("L'entrepôt");
    await replyField(asked).press("Shift+Enter");
    await replyField(asked).pressSequentially("de Lyon");
    await replyField(asked).press("Enter");
    await said(asked).nth(1).waitFor();
    expect(await said(asked).nth(1).locator(".thread-author").textContent()).toBe("You");
    // Its lines stay lines: the small markdown of a note breaks them as a detail does (T335).
    expect(await said(asked).nth(1).locator(".thread-text p").textContent()).toBe("L'entrepôtde Lyon");
    expect(await said(asked).nth(1).locator(".thread-text p br").count()).toBe(1);
    expect(await thread(asked).locator(".thread-waits").textContent()).toBe("Awaits Claude");
    expect(await replyField(asked).inputValue()).toBe("");
    // Still one discussion on the card, and two on the board.
    expect(await badge(reserved).textContent()).toBe("1");
    expect(await page.locator(".notes h2").textContent()).toBe("Open notes (2)");
    expect(await pending()).toContain(`reply ${answer} to ${asked} on ${reserved}: L'entrepôt`);
  });

  test("an image pasted in a reply is cited where the caret was, as in the detail (T347)", async () => {
    await openThread(asked);
    await replyField(asked).fill("Voir ");
    await replyField(asked).press("End");
    await pastePixel(replyField(asked));
    await until("the image is cited in the reply", async () =>
      /^Voir !\[\]\(files\/[0-9a-f]{64}\.png\)$/.test(await replyField(asked).inputValue()),
    );
    // Not sent: the threads stay as the tests after this one read them.
    await replyField(asked).fill("");
  });

  test("Claude's answer lands in the same thread, and a reply being typed elsewhere survives it", async () => {
    await openThread(rest);
    await replyField(rest).fill("Brouillon en cours");
    const [again] = await agent(`reply ${asked} "Toujours l'entrepôt ?"`, BOARD);
    await until("Claude's answer is in", async () => (await notesOf(asked)).length === 3);
    // The answer being typed elsewhere keeps its words and the keyboard through the repaint.
    expect(await replyField(rest).inputValue()).toBe("Brouillon en cours");
    expect(await replyField(rest).evaluate((field) => field === document.activeElement)).toBe(true);
    await replyField(rest).fill("");
    await openThread(asked);
    await said(asked).nth(2).waitFor();
    // Each note says when it was written: today, the time alone.
    const when = await said(asked).locator(".thread-when").allTextContents();
    expect(when).toHaveLength(3);
    for (const time of when) expect(time).toMatch(/^\d\d:\d\d( [AP]M)?$/);
    const texts = await said(asked).allTextContents();
    expect(texts.map((text, i) => text.replace(when[i] ?? "", ""))).toEqual([
      `Claude${asked}Qui réserve ?`,
      `You${answer}L'entrepôtde Lyon`,
      `Claude${again}Toujours l'entrepôt ?`,
    ]);
    expect(await thread(asked).locator(".thread-waits").textContent()).toBe("Awaits your answer");
  });

  test("a card points to its discussions, and a discussion points back to its card", async () => {
    const classes = async (locator: ReturnType<typeof card>): Promise<string[]> =>
      ((await locator.getAttribute("class")) ?? "").split(" ");
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("Escape");
    await page.locator("#tab-session").click();
    await card(reserved).click();
    // Chosen from the session, the card shows its detail, which leads to its discussions.
    const toNotes = page.locator(".card-panel-notes");
    await toNotes.waitFor();
    expect(await toNotes.textContent()).toBe("1 open note on this card");
    await toNotes.click();
    await until("the card's discussion is marked", async () =>
      (await classes(thread(asked))).includes("is-current"),
    );
    expect(await page.locator("#tab-notes").getAttribute("aria-selected")).toBe("true");
    expect(await classes(thread(rest))).not.toContain("is-current");
    await shot("15-threads");

    await page.keyboard.press("Escape");
    await until("nothing is selected", async () => !(await classes(card(reserved))).includes("is-selected"));
    await thread(asked).hover();
    await until("the card is pointed at", async () => (await classes(card(reserved))).includes("is-pointed"));
    await thread(asked).locator(".thread-on").click();
    await until("the card is selected", async () => (await classes(card(reserved))).includes("is-selected"));
    // The keyboard stays on the title as the tab is drawn again (T711): Escape there gives the card (T706),
    // and Escape on the card lets it go.
    await page.keyboard.press("Escape");
    await until("the card has the keyboard", async () =>
      page.evaluate(
        (x) => document.activeElement?.closest("g.card")?.getAttribute("data-id") === x,
        reserved,
      ),
    );
    await page.keyboard.press("Escape");
    await until(
      "nothing is selected again",
      async () => !(await classes(card(reserved))).includes("is-selected"),
    );
    // Answering a note shows its card as its title does, and leaves the keyboard in the answer.
    await thread(asked).locator(".thread-reply textarea").click();
    await until("the card is selected by the answer", async () =>
      (await classes(card(reserved))).includes("is-selected"),
    );
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("TEXTAREA");
    // Chosen from its discussion, the card leaves the reader in the Notes tab.
    expect(await page.locator("#tab-notes").getAttribute("aria-selected")).toBe("true");
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("Escape");
  });

  test("a note Claude adds opens the Notes tab on its own, and a card's count leads there too", async () => {
    const notesTab = page.locator("#tab-notes");
    const chosen = async () => (await notesTab.getAttribute("aria-selected")) === "true";
    await page.locator("#tab-session").click();
    const [cancelled] = await agent(`note "Et la commande annulée ?" --on ${placed}`, BOARD);
    await until("the Notes tab opened", chosen);
    // Opened without being asked, it is said to whoever does not see the panel change.
    await page
      .locator(".spoken", { hasText: "Claude wrote a note that waits for you: the Notes tab is open." })
      .waitFor({ state: "attached" });
    await thread(cancelled).waitFor();
    expect(await notesTab.locator(".tab-count").textContent()).toBe("3");

    await page.locator("#tab-history").click();
    await badge(placed).click();
    await until("the count led to the Notes tab", chosen);
    await page.keyboard.press("Escape");
    await openThread(cancelled);
    await thread(cancelled).locator(".thread-resolve").click();
    await thread(cancelled).waitFor({ state: "detached" });
  });

  test("resolving closes the whole thread", async () => {
    await openThread(asked);
    await thread(asked).locator(".thread-resolve").click();
    await thread(asked).waitFor({ state: "detached" });
    await until("the card no longer counts it", async () => (await badge(reserved).count()) === 0);
    expect(await page.locator(".notes h2").textContent()).toBe("Open notes (1)");
    expect(await pending()).toContain(`✓ note ${asked} resolved`);
  });

  test("closing a thread with an answer typed but not sent says it first: nothing typed is lost", async () => {
    const resolve = thread(rest).locator(".thread-resolve");
    await openThread(rest);
    expect(await resolve.textContent()).toBe("Resolve");
    await replyField(rest).fill("Réponse de dernière minute");
    // The button says what it will do with the words in the field.
    await until("the button offers both", async () => (await resolve.textContent()) === "Reply and resolve");
    await replyField(rest).fill("  ");
    await until("the button only closes", async () => (await resolve.textContent()) === "Resolve");
    await replyField(rest).fill("Réponse de dernière minute");
    await resolve.click();
    await thread(rest).waitFor({ state: "detached" });
    const told = await pending();
    expect(told).toContain(`to ${rest}: Réponse de dernière minute`);
    expect(told).toContain(`✓ note ${rest} resolved`);
  });

  test("a thread closed while its answer is typed keeps the answer, and sending it opens the thread again (T448)", async () => {
    const [late] = await agent(`note "Un dernier mot ?"`, BOARD);
    const held = page.locator(`.notes .thread.is-held[data-resolved="${late}"]`);
    const field = page.locator(`.notes [name="reply-${late}"]`);
    // The companion not yet told the human writes there (T449), Claude's resolve goes through.
    await page.route("**/api/writing", (route) => route.fulfill({ json: { ok: true } }));
    await openThread(late);
    await field.click();
    await page.keyboard.type("Non, attends : le stock");
    // The caret mid-answer, as when a word is being fixed.
    for (let i = 0; i < 9; i++) await page.keyboard.press("ArrowLeft");
    await agent(`resolve ${late}`, BOARD);
    await held.waitFor();
    // Text, caret and keyboard are where the reader left them, and the thread says what happened.
    expect(await field.inputValue()).toBe("Non, attends : le stock");
    expect(
      await field.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el === document.activeElement]),
    ).toEqual([14, true]);
    expect(await held.locator(".thread-held").textContent()).toBe(
      "Closed while you were typing: sending your answer opens it again.",
    );
    expect(await held.locator(".thread-resolve").count()).toBe(0);
    // A reload of the tab keeps the answer: it is a draft of the tab's session.
    await page.reload();
    await page.locator(".board-picker select").selectOption(BOARD);
    await page.locator("#tab-notes").click();
    await held.waitFor();
    expect(await field.inputValue()).toBe("Non, attends : le stock");
    // Sending it opens the thread again, the answer in it.
    await field.focus();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await thread(late).waitFor();
    await until("the answer is in the thread", async () => (await said(late).count()) === 2);
    expect(await said(late).nth(1).locator("p").textContent()).toBe("Non, attends : le stock");
    const told = await pending();
    expect(told).toContain(`↺ note ${late} reopened`);
    expect(told).toContain(`to ${late}: Non, attends : le stock`);
    await page.unroute("**/api/writing");
    await agent(`resolve ${late}`, BOARD);
  });

  test("an answer that opened a closed thread is taken back in one step: the thread is closed again, without it (T453)", async () => {
    const [late] = await agent(`note "Encore un mot ?"`, BOARD);
    const held = page.locator(`.notes .thread.is-held[data-resolved="${late}"]`);
    const field = page.locator(`.notes [name="reply-${late}"]`);
    // The companion not yet told the human writes there (T449): Claude's resolve goes through.
    await page.route("**/api/writing", (route) => route.fulfill({ json: { ok: true } }));
    await field.fill("Oui : le stock");
    await agent(`resolve ${late}`, BOARD);
    await held.waitFor();
    await field.press("Enter");
    await until("the answer is in the thread", async () => (await said(late).count()) === 2);
    await field.press("Escape");
    await page.keyboard.press("Control+z");
    await until("closed again, without the answer", async () => {
      const notes = await notesOf(late);
      return notes.length === 1 && notes[0]?.resolved === true;
    });
    await page.unroute("**/api/writing");
  });

  test("Reply and resolve is one gesture: one undo takes back the answer and the closing (T454)", async () => {
    const [last] = await agent(`note "Un tout dernier ?"`, BOARD);
    await thread(last).locator(`[name="reply-${last}"]`).fill("Non, c'est tout");
    const resolve = thread(last).locator(".thread-resolve");
    await until("the button offers both", async () => (await resolve.textContent()) === "Reply and resolve");
    await resolve.click();
    await until("answered and closed", async () => {
      const notes = await notesOf(last);
      return notes.length === 2 && notes.every((n) => n.resolved);
    });
    // The page has it too: its Undo takes back what it shows.
    await thread(last).waitFor({ state: "detached" });
    await page.keyboard.press("Control+z");
    await until("open again, without the answer", async () => {
      const notes = await notesOf(last);
      return notes.length === 1 && notes[0]?.resolved === false;
    });
    await agent(`resolve ${last}`, BOARD);
  });

  test("a note's card out of sight comes whole into view, a margin from the edge it came by (T373)", async () => {
    const [left, right] = await agent(
      `board new "Bords" --id bords\nadd event "À gauche" --col 1 --alias g\nadd event "À droite" --col 14 --alias d\nnote "Et celle-ci ?" --on @g\nnote "Et celle-là ?" --on @d`,
    );
    await page.locator(".board-picker select").selectOption("bords");
    await page.locator("#tab-notes").click();
    const scroll = page.locator(".canvas-scroll");
    // A discussion's card shown from its line when folded, from its card's name when open (T516).
    const on = (id: string) =>
      page.locator(
        `.notes .thread.is-folded[data-on="${id}"] .thread-line, .notes .thread:not(.is-folded)[data-on="${id}"] .thread-on`,
      );
    const gaps = async (id: string) => {
      const [c, seen] = await Promise.all([card(id).boundingBox(), scroll.boundingBox()]);
      if (!c || !seen) return { left: -1, right: -1 };
      return { left: c.x - seen.x, right: seen.x + seen.width - (c.x + c.width) };
    };
    // Far on the right: the card comes in whole, its right edge a margin from the board's.
    await scroll.evaluate((el) => el.scrollTo({ left: 0 }));
    expect((await gaps(right)).right).toBeLessThan(0);
    await on(right).click();
    await until("the right card whole in view", async () => {
      const g = await gaps(right);
      return g.left >= 0 && g.right >= 8;
    });
    // Far on the left: its left edge a margin from the board's.
    await scroll.evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
    expect((await gaps(left)).left).toBeLessThan(0);
    await on(left).click();
    await until("the left card whole in view", async () => {
      const g = await gaps(left);
      return g.right >= 0 && g.left >= 8;
    });
  });

  test("a card read in a sheet comes whole into sight left of the sheet, from far on the right (T619)", async () => {
    const [far] = await agent(
      `board new "Feuille loin" --id feuille-loin\nadd event "Tout à droite" --col 16 --alias d\nnote "Et là ?" --on @d`,
    );
    await page.locator(".board-picker select").selectOption("feuille-loin");
    await page.locator("#tab-notes").click();
    await page
      .locator(
        `.notes .thread.is-folded[data-on="${far}"] .thread-line, .notes .thread:not(.is-folded)[data-on="${far}"] .thread-on`,
      )
      .click();
    await until("the card chosen", async () => (await card(far ?? "").count()) === 1);
    const scroll = page.locator(".canvas-scroll");
    // The keyboard on the card, the board scrolled back to its start: the sheet opens and brings the card back.
    await card(far ?? "").evaluate((g: SVGGElement) => g.focus({ preventScroll: true }));
    await scroll.evaluate((el) => el.scrollTo({ left: 0 }));
    await page.keyboard.press("v");
    const sheet = page.locator(".card-sheet");
    await sheet.waitFor();
    await until("the card whole, left of the sheet", async () => {
      const [c, box, seen] = await Promise.all([
        card(far ?? "").boundingBox(),
        sheet.boundingBox(),
        scroll.boundingBox(),
      ]);
      return c !== null && box !== null && seen !== null && c.x >= seen.x && c.x + c.width <= box.x;
    });
    await page.keyboard.press("Escape");
    await agent("board rm feuille-loin");
    await leftBoard("feuille-loin");
  });

  test("each click on a note brings its card back, even after its column was scrolled away by hand (T621)", async () => {
    const adds = Array.from(
      { length: 24 },
      (_, i) => `add task "Carte ${i + 1}" --lane todo --alias c${i + 1}`,
    );
    const ids = await agent(
      `board new "Retour" --format kanban --id note-retour\n${adds.join("\n")}\nnote "Et celle-ci ?" --on @c22`,
    );
    const far = ids[21] ?? "";
    await page.locator(".board-picker select").selectOption("note-retour");
    await page.locator("#tab-notes").click();
    const on = page.locator(
      `.notes .thread.is-folded[data-on="${far}"] .thread-line, .notes .thread:not(.is-folded)[data-on="${far}"] .thread-on`,
    );
    const inSight = async () => {
      if ((await card(far).count()) === 0) return false;
      const [c, seen] = await Promise.all([
        card(far).boundingBox(),
        page.locator(".canvas-scroll").boundingBox(),
      ]);
      return !!c && !!seen && c.y >= seen.y && c.y + c.height <= seen.y + seen.height;
    };
    await until(
      "the column is drawn",
      async () => (await page.locator(".unseen-chip.is-below").count()) === 1,
    );
    expect(await inSight()).toBe(false);
    await on.click();
    await until("the card brought into sight", inSight);
    // Scrolled back to the top by hand: the card goes out of sight, chosen still.
    const head = await page.locator("g.card", { hasText: "Carte 1" }).first().boundingBox();
    const top = await card(far).boundingBox();
    await page.mouse.move((top?.x ?? head?.x ?? 0) + 40, (top?.y ?? 0) + 20);
    await until("scrolled away from it", async () => {
      await page.mouse.wheel(0, -400);
      return !(await inSight());
    });
    await until(
      "the column at rest",
      async () => (await page.locator(".is-scrolling, .is-wheeling").count()) === 0,
    );
    await on.click();
    await until("brought back by the second click", inSight);
    await agent("board rm note-retour");
    await leftBoard("note-retour");
  });
});

describe("what Claude has not read yet", () => {
  const BOARD = "non-lu";
  const WORDS = "Not read by Claude yet";
  const cardMark = (id: string) => card(id).locator(".card-unread");
  const threadMark = (id: string) => page.locator(`.notes .thread[data-thread="${id}"] .thread-unread`);

  test("a card the human renamed and a thread they answered are marked, until Claude has read them", async () => {
    const [issued, paid, chase] = await agent(
      `board new "Non lu" --id ${BOARD}\nadd event "Facture émise" --col 1\nadd event "Facture payée" --col 2\nnote "Qui relance ?"`,
    );
    await page.locator(".board-picker select").selectOption(BOARD);
    await card(paid).getByText("Facture payée").waitFor();
    expect(await page.locator(".card-unread, .thread-unread").count()).toBe(0);

    await card(issued).dblclick();
    await typeInEditor("Facture envoyée");
    await cardMark(issued).waitFor();
    // Said in words too: to a pointer on the mark, and in the card's name for a screen reader.
    expect(await cardMark(issued).locator("title").textContent()).toBe(WORDS);
    expect(await card(issued).getAttribute("aria-label")).toEndWith(WORDS);
    expect(await cardMark(paid).count()).toBe(0);

    // Already there when the board was shown, the note is read in its tab.
    await page.locator("#tab-notes").click();
    const reply = page.locator(`.notes .thread[data-thread="${chase}"] .thread-reply [name^=reply-]`);
    // Escape leaves the field for the board, by the keyboard alone; the words begun stay for later (S331).
    await reply.fill("La comp");
    await reply.press("Escape");
    expect(await page.evaluate(() => document.activeElement?.matches("g.card") ?? false)).toBe(true);
    expect(await reply.inputValue()).toBe("La comp");
    await reply.fill("La compta");
    await reply.press("Enter");
    await threadMark(chase).waitFor();
    expect(await threadMark(chase).textContent()).toBe(WORDS);
    await shot("18-unread");

    // The marks tell about now: a board shown as it was carries none.
    await openHistory();
    await page.locator(".history button", { hasText: "◄" }).click();
    await page.locator(".banner").waitFor({ state: "visible" });
    await card(issued).getByText("Facture envoyée").waitFor();
    expect(await page.locator(".card-unread, .thread-unread").count()).toBe(0);
    await page.locator(".banner button").click();
    await cardMark(issued).waitFor();

    // The session reads its digest, as the hooks do.
    await fetch(`${running.url}/api/changes?session=${SESSION}&ack=1`);
    await cardMark(issued).waitFor({ state: "detached" });
    await threadMark(chase).waitFor({ state: "detached" });
    // Read, the card is heard by its words alone.
    expect(await card(issued).getAttribute("aria-label")).toStartWith(`Facture envoyée · ${issued}`);
    expect(await card(issued).getAttribute("aria-label")).not.toEndWith(WORDS);
  });
});

// The two events of the board "ajout-case", read by the describes that follow it too.
let [placed, reserved] = ["", ""];

describe("adding where the pointer is", () => {
  const offer = (type: string) => page.locator(`.sideco-board .add-here[data-type="${type}"]`);
  const offers = () => page.locator(".sideco-board .add-here");
  let policy = "";

  test("retro: a column offers one + per kind of card, and the card lands in that column", async () => {
    const [tests] = await agent(
      `board new "Rétro du sprint" --format retro --id ajout\nadd point "Les tests d'abord" --lane keep`,
    );
    await page.locator(".board-picker select").selectOption("ajout");
    await card(tests).getByText("Les tests").waitFor();
    // Nothing is offered while the pointer is elsewhere.
    await page.mouse.move(700, 20);
    expect(await offers().count()).toBe(0);

    const lane = await page.locator(".band-lane .lane-label", { hasText: "Try" }).boundingBox();
    if (!lane) throw new Error("no Try lane");
    await page.mouse.move(lane.x + 60, lane.y + 150);
    await offer("action").waitFor();
    // One + per kind of card, and the × of the empty lane: a retro's lanes are its own.
    expect(await offers().count()).toBe(3);
    expect(await offer("remove-lane").count()).toBe(1);
    expect(await offer("action").getAttribute("aria-label")).toBe("Add: Action");
    expect(await offer("point").getAttribute("aria-label")).toBe("Add: Observation");
    // Let the offer finish fading in before the picture.
    await Bun.sleep(200);
    await shot("16-add-here");

    const action = mint(await workspace(), "T");
    await offer("action").click();
    await typeInEditor("Écrire le test avant le code");
    await until("the action is in Try", async () => {
      const added = await elementOf("ajout", action);
      return added?.type === "action" && added.lane === "try";
    });
    await card(action).getByText("Écrire le test").waitFor();
    // How to add is in the keys sheet; the palette keeps the types, each saying what it is for on hover.
    expect(await page.locator(".palette .how").count()).toBe(0);
    expect(await page.locator(".palette .type", { hasText: "Action" }).getAttribute("title")).toContain(
      " · ",
    );
  });

  test("kanban: a + between two cards inserts a card of the kind above, before the one below (T700)", async () => {
    const [before, after] = await agent(
      `board new "Entre deux" --format kanban --id entre\nadd task "Avant" --lane todo\nadd task "Après" --lane todo`,
    );
    await page.locator(".board-picker select").selectOption("entre");
    await card(after).getByText("Après").waitFor();
    const gap = page.locator(".sideco-board .add-here[data-gap]");
    const [top, foot] = [await card(before).boundingBox(), await card(after).boundingBox()];
    if (!top || !foot) throw new Error("no cards");
    // On a card, nothing is offered between: the "+" waits for the gap.
    await page.mouse.move(top.x + top.width / 2, top.y + top.height / 2);
    await Bun.sleep(100);
    expect(await gap.count()).toBe(0);
    await page.mouse.move(foot.x + foot.width / 2, (top.y + top.height + foot.y) / 2);
    await gap.waitFor();
    expect(await gap.getAttribute("data-before")).toBe(after);
    expect(await gap.getAttribute("data-type")).toBe("task");
    const added = mint(await workspace(), "T");
    await gap.click();
    await typeInEditor("Entre les deux");
    await until("the task is between the two", async () => {
      const board = (await workspace()).boards.find((b) => b.id === "entre");
      const order = board?.elements.filter((e) => e.lane === "todo").map((e) => e.id);
      return JSON.stringify(order) === JSON.stringify([before, added, after]);
    });
  });

  test("timeline: a cell offers the kind of its row, and the card lands in that step", async () => {
    [placed, reserved] = await agent(
      `board new "Ajout en case" --id ajout-case\nadd event "Commande passée" --col 1\nadd event "Stock réservé" --col 2`,
    );
    await page.locator(".board-picker select").selectOption("ajout-case");
    await card(reserved).getByText("Stock réservé").waitFor();
    // The row names sit over the cards, where they stay while the board scrolls.
    const row = await page.locator(".heads-rows .band-label", { hasText: "Policy" }).boundingBox();
    const e2 = await centre(reserved);
    if (!row) throw new Error("no Policy row");
    await page.mouse.move(e2.x, row.y + row.height / 2);
    await offer("policy").waitFor();
    expect(await offers().count()).toBe(1);
    await Bun.sleep(200);
    await shot("17-add-in-cell");

    policy = mint(await workspace(), "R");
    await offer("policy").click();
    await typeInEditor("Quand stock réservé, facturer");
    await until("the policy is in step 2", async () => (await elementOf("ajout-case", policy))?.col === 2);
    await card(policy).waitFor();
  });

  test("timeline: the edge between two steps offers a column, and the steps after it move over", async () => {
    const e2 = await settled(reserved);
    const heading = await page.locator(".band-step-label", { hasText: /^2$/ }).boundingBox();
    if (!heading) throw new Error("no heading for step 2");
    // Just right of the rule that opens step 2, as high as the step numbers.
    await page.mouse.move(e2.x - 4, heading.y + heading.height / 2);
    const column = page.locator('.sideco-board .add-here[data-column="2"]');
    await column.waitFor();
    expect(await offers().count()).toBe(1);
    expect(await column.getAttribute("aria-label")).toBe("Insert a column here");
    await Bun.sleep(200);
    await shot("20-insert-column");

    await column.click();
    await until("step 2 moved to 3", async () => (await elementOf("ajout-case", reserved))?.col === 3);
    expect((await elementOf("ajout-case", policy))?.col).toBe(3);
    expect((await elementOf("ajout-case", placed))?.col).toBe(1);
  });

  test("timeline: an empty step offers a « × » at its top, and the steps after it move back", async () => {
    // The card added before is still selected: its toolbar would cover the step.
    await page.keyboard.press("Escape");
    await page.locator(".card-tools").waitFor({ state: "hidden" });
    // Step 2 is the empty one the column made; its event cell is level with the first event, one step right.
    const e1 = await centre(placed);
    const step = await page.locator(".band-step-label", { hasText: /^2$/ }).boundingBox();
    if (!step) throw new Error("no heading for step 2");
    await page.mouse.move(step.x + step.width / 2, e1.y);
    const remove = page.locator('.sideco-board .add-here[data-type="remove-column"][data-column="2"]');
    await remove.waitFor();
    expect(await remove.getAttribute("aria-label")).toBe("Remove column 2");
    await Bun.sleep(200);
    await shot("21-remove-step");

    await remove.click();
    await until("step 3 moved back to 2", async () => (await elementOf("ajout-case", reserved))?.col === 2);
    expect((await elementOf("ajout-case", policy))?.col).toBe(2);
    await page.keyboard.press("Control+z");
    await until(
      "Undo puts the empty step back",
      async () => (await elementOf("ajout-case", reserved))?.col === 3,
    );
    // The page offers Redo once the undo has reached it, not before.
    await page.locator("button:not([disabled])", { hasText: /^Redo$/ }).waitFor();
    await page.keyboard.press("Control+Shift+z");
    await until("Redo takes it out again", async () => (await elementOf("ajout-case", reserved))?.col === 2);
  });

  test("the offer leaves with the pointer, and is not made on a board shown as it was", async () => {
    // The card added before is still selected: its toolbar, kept inside the window, would cover the second event.
    await page.keyboard.press("Escape");
    await page.locator(".card-tools").waitFor({ state: "hidden" });
    const e2 = await centre(reserved);
    await page.mouse.move(e2.x, e2.y);
    await offer("event").waitFor();
    await page.mouse.move(700, 20);
    await until("the offer is gone", async () => (await offers().count()) === 0);

    await openHistory();
    await page.locator(".history button", { hasText: "◄" }).click();
    await page.locator(".banner").waitFor({ state: "visible" });
    await page.mouse.move(e2.x, e2.y + 4);
    await Bun.sleep(150);
    expect(await offers().count()).toBe(0);
    await page.locator(".banner button").click();
    await page.locator(".banner").waitFor({ state: "hidden" });
    await page.mouse.move(e2.x, e2.y);
    await offer("event").waitFor();
  });
});

describe("reopening a card without changing it", () => {
  test("says nothing to Claude: not its label, not a detail Claude wrote on several lines", async () => {
    const detail = "Paiement par carte.\nVirement refusé.";
    // Posted as JSON: the CLI grammar holds one command per line.
    const posted = await fetch(`${running.url}/api/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        actor: "agent",
        session: SESSION,
        commands: [{ kind: "annotate", board: "ajout-case", id: placed, detail }],
      }),
    });
    expect(posted.ok).toBe(true);
    await card(placed).locator(".card-detail").waitFor();
    const before = (await workspace()).seq;
    const field = page.locator("textarea.card-panel-editor");
    const editor = page.locator("textarea.card-editor");

    await card(placed).click();
    await page.locator(".card-tools button", { hasText: "Detail" }).click();
    await field.waitFor({ state: "visible" });
    // A detail is read before it is changed: nothing comes selected, the caret waits at its start.
    expect(
      await field.evaluate(
        (f: HTMLTextAreaElement) =>
          document.activeElement === f && f.selectionStart === 0 && f.selectionEnd === 0,
      ),
    ).toBe(true);
    expect(await field.getAttribute("aria-label")).toBe(`Detail of ${placed}`);
    await field.press("ControlOrMeta+Enter");
    await field.waitFor({ state: "hidden" });

    await card(placed).dblclick();
    await editor.waitFor({ state: "visible" });
    await editor.press("Enter");
    await editor.waitFor({ state: "hidden" });

    await Bun.sleep(200);
    expect((await workspace()).seq).toBe(before);
    expect((await elementOf("ajout-case", placed))?.detail).toBe(detail);
  });

  test("a detail typed on several lines keeps its lines: Enter breaks the line, ⌘/Ctrl+Enter saves", async () => {
    const field = page.locator("textarea.card-panel-editor");
    await card(placed).click();
    await page.locator(".card-tools button", { hasText: "Detail" }).click();
    await field.waitFor({ state: "visible" });
    await field.fill("Première  ligne");
    await field.press("Enter");
    await field.pressSequentially("seconde ligne");
    await field.press("ControlOrMeta+Enter");
    await field.waitFor({ state: "hidden" });
    // The keyboard is back on the card the detail is about, and the ear is told it is kept.
    expect(await page.evaluate(() => document.activeElement?.getAttribute("data-id"))).toBe(placed);
    await until(
      "the detail is kept line by line",
      async () => (await elementOf("ajout-case", placed))?.detail === "Première ligne\nseconde ligne",
    );
    await until(
      "the save is said",
      async () => (await page.locator(".spoken").textContent()) === `Detail of ${placed} saved`,
    );
    await page.keyboard.press("Escape");
  });
});

describe("the chosen card, read in the right panel", () => {
  const panel = () => page.locator(".card-panel");

  test("shows the card's name, its kind and its whole detail, line by line", async () => {
    // Posted as JSON: the CLI grammar holds one command per line.
    const posted = await fetch(`${running.url}/api/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        actor: "agent",
        session: SESSION,
        commands: [
          {
            kind: "annotate",
            board: "ajout-case",
            id: placed,
            detail: "Paiement par carte.\nVirement refusé.",
          },
        ],
      }),
    });
    expect(posted.ok).toBe(true);
    // A card chosen while the session is shown opens the Detail tab.
    await page.locator("#tab-session").click();
    await card(placed).click();
    await panel().waitFor({ state: "visible" });
    expect(await page.locator("#tab-detail").getAttribute("aria-selected")).toBe("true");
    expect(await panel().locator("h2").textContent()).toBe(`Card ${placed}`);
    expect(await panel().locator(".card-panel-name").textContent()).toBe(
      (await elementOf("ajout-case", placed))?.label ?? null,
    );
    // Under its name: who added it, and who changed it last, at what hour (S311).
    expect(await panel().locator(".card-panel-facts").textContent()).toMatch(
      /^Added by (you|Claude) · changed by Claude at \d\d:\d\d$/,
    );
    // One paragraph, its two lines kept.
    expect(await panel().locator(".card-panel-detail p").count()).toBe(1);
    expect(await panel().locator(".card-panel-detail p br").count()).toBe(1);
    expect(await panel().locator(".card-panel-detail p").textContent()).toBe(
      "Paiement par carte.Virement refusé.",
    );
    // Read first: the detail comes before the labels and their field (T537).
    expect(
      await panel().evaluate((p) => {
        const detail = p.querySelector(".card-panel-detail");
        const labels = p.querySelector(".card-panel-labels");
        return (
          !!detail &&
          !!labels &&
          !!(detail.compareDocumentPosition(labels) & Node.DOCUMENT_POSITION_FOLLOWING)
        );
      }),
    ).toBe(true);
    await shot("55-card-panel");
  });

  test("reads the detail as simple markdown, and HTML as words", async () => {
    const detail =
      "**Règle** : voir [la doc](https://example.org/regle), `stock`.\n- payer\n- livrer\n\n<b>pas du gras</b>";
    await fetch(`${running.url}/api/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        actor: "agent",
        session: SESSION,
        commands: [{ kind: "annotate", board: "ajout-case", id: placed, detail }],
      }),
    });
    const shown = panel().locator(".card-panel-detail");
    await shown.locator("strong").waitFor();
    expect(await shown.locator("strong").textContent()).toBe("Règle");
    const link = shown.locator("a");
    expect(await link.getAttribute("href")).toBe("https://example.org/regle");
    expect(await link.getAttribute("rel")).toBe("noopener noreferrer");
    // Read on the panel: the link in the accent made for words, the code in a chip that shows.
    const style = (locator: ReturnType<typeof page.locator>, property: string) =>
      locator.evaluate((e, p) => getComputedStyle(e).getPropertyValue(p), property);
    const accentText = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--accent-text").trim(),
    );
    expect(await style(link, "color")).toBe(
      await page.evaluate((c) => {
        const probe = document.createElement("i");
        probe.style.color = c;
        document.body.append(probe);
        const rgb = getComputedStyle(probe).color;
        probe.remove();
        return rgb;
      }, accentText),
    );
    expect(await style(shown.locator("code"), "border-top-style")).toBe("solid");
    expect(await shown.locator("li").allTextContents()).toEqual(["payer", "livrer"]);
    expect(await shown.locator("b").count()).toBe(0);
    expect(await shown.locator("p").last().textContent()).toBe("<b>pas du gras</b>");
    await shot("56-card-panel-markdown");
  });

  test("a file of the repository named in the detail opens with its app; one the repository keeps out does not (T327)", async () => {
    writeFileSync(join(root, "notes.md"), "# Notes");
    writeFileSync(join(root, "secret.md"), "non suivi");
    Bun.spawnSync(["git", "init", "-q"], { cwd: root });
    Bun.spawnSync(["git", "add", "notes.md"], { cwd: root });
    try {
      await agent(`detail ${placed} "Voir \`notes.md\`, puis secret.md et docs/absent.md."`, "ajout-case");
      const shown = panel().locator(".card-panel-detail");
      const notes = shown.locator("a.file-link", { hasText: "notes.md" });
      await notes.waitFor();
      expect(await shown.locator("a.file-link").count()).toBe(2);
      await notes.click();
      await until("opened by the system", async () => openedFiles.includes(join(root, "notes.md")));
      const absent = shown.locator("a.file-link", { hasText: "docs/absent.md" });
      await absent.click();
      await until(
        "said refused on the link",
        async () => (await absent.getAttribute("class"))?.includes("is-refused") ?? false,
      );
      expect(await absent.getAttribute("title")).toBe("docs/absent.md is not a file of the repository");
      expect(openedFiles).toHaveLength(1);
    } finally {
      rmSync(join(root, ".git"), { recursive: true, force: true });
    }
  });

  test("a card cited by #ID leads to it on its board, struck through once removed; an id no board holds stays words (T343, T402)", async () => {
    const [cited] = await agent('board new "Citée" --format kanban --id citee\nadd task "Ailleurs"');
    await agent(`detail ${placed} "Voir #${cited} et #Z9, pas ${cited}."`, "ajout-case");
    const shown = panel().locator(".card-panel-detail");
    const link = shown.locator("a.card-link");
    await link.waitFor();
    expect(await link.count()).toBe(1);
    expect(await link.textContent()).toBe(`#${cited}`);
    expect(await shown.textContent()).toContain("#Z9");
    await link.click();
    await until("the page is on the card cited", async () =>
      page.evaluate(() => location.hash).then((hash) => hash === `#/b/citee/${cited}`),
    );
    await card(cited).waitFor();
    // Back on the card the next tests read, by its address, before the board cited goes: leaving it is the page's own move.
    await page.evaluate((hash) => {
      location.hash = hash;
    }, `#/b/ajout-case/${placed}`);
    await panel().locator(".card-panel-detail", { hasText: "Voir" }).waitFor();
    // Removed, the card cited is a link struck through to its board, its bubble saying why (T402).
    await agent(`rm ${cited}`, "citee");
    const removed = shown.locator("a.card-link.is-removed");
    await removed.waitFor();
    expect(await removed.textContent()).toBe(`#${cited}`);
    expect(await removed.getAttribute("title")).toBe(`${cited} was removed from Citée`);
    expect(await removed.getAttribute("href")).toBe("#/b/citee");
    await agent("board rm citee");
    await until(
      "the board cited is gone",
      async () => !(await workspace()).boards.some((b) => b.id === "citee"),
    );
  });

  test("writes the detail where it is read, and Esc leaves it as it was", async () => {
    const field = panel().locator("textarea.card-panel-editor");
    await panel().locator("button", { hasText: "Edit the detail" }).click();
    await field.waitFor({ state: "visible" });
    expect(await field.getAttribute("aria-label")).toBe(`Detail of ${placed}`);
    // The whole detail from its first line: the field grows with its words.
    expect(await field.evaluate((f: HTMLTextAreaElement) => f.scrollHeight <= f.clientHeight + 2)).toBe(true);
    const expectedSave = (await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform)))
      ? "⌘↵ saves"
      : "Ctrl + Enter saves";
    expect(await panel().locator(".card-panel-keys").textContent()).toContain(expectedSave);
    await shot("58-card-panel-editing");
    const before = (await workspace()).seq;
    await field.press("End");
    await field.pressSequentially(" brouillon");
    await field.press("Escape");
    await field.waitFor({ state: "hidden" });
    // Nothing was kept, and the keyboard is back on the button it left.
    expect((await workspace()).seq).toBe(before);
    expect(await page.evaluate(() => document.activeElement?.classList.contains("edit-detail"))).toBe(true);
  });

  test("# in the detail offers the cards; Enter writes #ID, Escape puts the list away and only it (T344)", async () => {
    const field = panel().locator("textarea.card-panel-editor");
    await panel().locator("button", { hasText: "Edit the detail" }).click();
    await field.waitFor({ state: "visible" });
    const before = (await workspace()).seq;
    const offered = page.locator(".card-complete [role=option]");
    // The field points at the list only while it is shown: an id the page lacks is no list (S471, T556).
    expect(await field.getAttribute("aria-controls")).toBeNull();
    await field.press("End");
    await field.pressSequentially(" #");
    await offered.first().waitFor();
    expect(await field.getAttribute("aria-controls")).toBe("card-complete");
    // No aria-expanded: a text field does not take it (axe aria-allowed-attr).
    expect(await field.getAttribute("aria-expanded")).toBeNull();
    await field.press("Escape");
    await offered.first().waitFor({ state: "detached" });
    expect(await field.getAttribute("aria-controls")).toBeNull();
    // The list went, the field stayed open.
    expect(await field.isVisible()).toBe(true);
    await field.pressSequentially(placed);
    await until(
      "the card is offered first",
      async () => (await offered.first().textContent())?.startsWith(`#${placed}`) ?? false,
    );
    expect(await offered.first().getAttribute("aria-selected")).toBe("true");
    await field.press("Enter");
    await offered.first().waitFor({ state: "detached" });
    expect(await field.inputValue()).toEndWith(`#${placed} `);
    await field.press("Escape");
    await field.waitFor({ state: "hidden" });
    expect((await workspace()).seq).toBe(before);
  });

  test("an image pasted in the detail is kept beside the journal and shown; Undo takes the citation, never the bytes (T345)", async () => {
    const field = panel().locator("textarea.card-panel-editor");
    await panel().locator("button", { hasText: "Edit the detail" }).click();
    await field.waitFor({ state: "visible" });
    await field.press("End");
    await pastePixel(field);
    await until("the image is cited at the caret", async () =>
      /!\[\]\(files\/[0-9a-f]{64}\.png\)$/.test(await field.inputValue()),
    );
    const path = /files\/[0-9a-f]{64}\.png/.exec(await field.inputValue())?.[0] ?? "";
    expect(existsSync(join(dataDir(root), path))).toBe(true);
    await field.press("ControlOrMeta+Enter");
    const image = panel().locator(".card-panel-detail img.detail-image");
    await image.waitFor();
    expect(await image.getAttribute("src")).toBe(path);
    await until("the image is served", async () =>
      image.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth === 1),
    );
    // A click shows it at the window's size, Escape puts it back, and the keys are where they were (T538).
    const opener = panel().locator("button.image-open");
    expect(await opener.getAttribute("aria-label")).toBe("Enlarge the image");
    await opener.click();
    const zoomed = page.locator("dialog.image-zoom[open] img");
    await zoomed.waitFor();
    expect(await zoomed.getAttribute("src")).toBe(path);
    await page.keyboard.press("Escape");
    await zoomed.waitFor({ state: "detached" });
    expect(await opener.evaluate((b) => b === document.activeElement)).toBe(true);
    // A click anywhere on it puts it back too.
    await opener.click();
    await zoomed.click();
    await page.locator("dialog.image-zoom[open]").waitFor({ state: "detached" });
    await page.locator(".undo button").first().click();
    await image.waitFor({ state: "detached" });
    expect(existsSync(join(dataDir(root), path))).toBe(true);
    await page.locator(".undo button").last().click();
    await image.waitFor();
    // As it was for the tests after this one.
    await page.locator(".undo button").first().click();
    await image.waitFor({ state: "detached" });
  });

  test("E on a card opens its detail in the panel; another card chosen meanwhile waits", async () => {
    await card(placed).focus();
    await page.keyboard.press("e");
    const field = panel().locator("textarea.card-panel-editor");
    await field.waitFor({ state: "visible" });
    expect(await page.evaluate(() => document.activeElement?.classList.contains("card-panel-editor"))).toBe(
      true,
    );
    // Choosing another card does not take the words away: the panel stays on the one being written.
    await card(reserved).click();
    expect(await panel().locator("h2").textContent()).toBe(`Card ${placed}`);
    await panel().locator("button", { hasText: "Cancel" }).click();
    await field.waitFor({ state: "hidden" });
    expect(await panel().locator("h2").textContent()).toBe(`Card ${reserved}`);
    await card(placed).click();
  });

  test("the Session tab, once chosen, stays while the board changes under it", async () => {
    await page.locator("#tab-session").click();
    await panel().waitFor({ state: "hidden" });
    await agent(`rename ${placed} "Paiement accepté"`, "ajout-case");
    await until("the board has the new name", async () =>
      ((await card(placed).textContent()) ?? "").includes("Paiement accepté"),
    );
    expect(await page.locator(".session").isVisible()).toBe(true);
    await page.locator("#tab-detail").click();
    expect(await panel().locator(".card-panel-name").textContent()).toBe("Paiement accepté");
  });

  test("with no card chosen, Detail is quiet and the arrows pass it by", async () => {
    await page.keyboard.press("Escape");
    await panel().waitFor({ state: "hidden" });
    const detail = page.locator("#tab-detail");
    expect(await detail.getAttribute("aria-disabled")).toBe("true");
    // The card left, the panel goes back to Notes, not to Session (T539).
    expect(await page.locator("#tab-notes").getAttribute("aria-selected")).toBe("true");
    await detail.click({ force: true });
    expect(await page.locator("#tab-notes").getAttribute("aria-selected")).toBe("true");
    await page.locator("#tab-session").click();
    // From Session, the last, round past the quiet Detail to Notes (T348).
    await page.keyboard.press("ArrowRight");
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("tab-notes");
    await page.keyboard.press("ArrowRight");
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("tab-history");
    await page.keyboard.press("ArrowRight");
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("tab-session");
    await shot("57-tabs");
  });

  const foldedRight = () => page.locator(".work").evaluate((w) => w.classList.contains("fold-right"));

  test("Detail on a card's bar opens the folded panel on its Detail tab", async () => {
    await page.locator("#tab-history").click();
    await page.keyboard.press("]");
    await until("the right panel is folded", foldedRight);
    await card(placed).click();
    await page.locator(".card-tools button", { hasText: "Detail" }).click();
    await until("the right panel is open again", async () => !(await foldedRight()));
    expect(await page.locator("#tab-detail").getAttribute("aria-selected")).toBe("true");
    await panel().waitFor({ state: "visible" });
    await page.keyboard.press("Escape");
  });

  test("the ≡ a card wears opens its detail, the panel too when it was folded", async () => {
    await page.locator("#tab-session").click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("]");
    await until("the right panel is folded", foldedRight);
    // Heard as well as seen: the name says the card has a detail.
    expect(await card(placed).getAttribute("aria-label")).toContain(" · has a detail");
    await card(placed).locator(".card-detail").click();
    await until("the right panel is open again", async () => !(await foldedRight()));
    expect(await page.locator("#tab-detail").getAttribute("aria-selected")).toBe("true");
    expect(await panel().locator(".card-panel-name").textContent()).toBe(
      (await elementOf("ajout-case", placed))?.label ?? null,
    );
    // Read, not written: the detail is shown, no editor opened.
    expect(await page.locator(".card-panel.is-editing").count()).toBe(0);
    // Chosen already, it opens the tab again from another one.
    await page.locator("#tab-history").click();
    await card(placed).locator(".card-detail").click();
    await until(
      "back on Detail",
      async () => (await page.locator("#tab-detail").getAttribute("aria-selected")) === "true",
    );
    await page.keyboard.press("Escape");
  });

  test("each tab is its icon, drawn alike; the chosen one says its name beside it; only icons in the rail (S330)", async () => {
    const shown = (locator: ReturnType<typeof page.locator>) =>
      locator.evaluateAll((all) => all.map((e) => e.getBoundingClientRect().width > 4));
    // Every tab shows its icon; the tab chosen alone spells its name, the others say it on hover and to a screen reader.
    await page.locator("#tab-session").click();
    const names = page.locator(".tabs .tab .tab-label");
    expect(await shown(names)).toEqual([false, false, false, true]);
    expect(await shown(page.locator(".tabs .tab-icon"))).toEqual([true, true, true, true]);
    // With the keys that open it (T338, T353).
    expect(await page.locator("#tab-history").getAttribute("title")).toBe("History (P then H)");
    expect(await page.getByRole("tab", { name: "History" }).count()).toBe(1);
    await page.locator("#tab-history").click();
    expect(await shown(names)).toEqual([false, false, true, false]);
    await page.locator("#tab-session").click();
    // Its count of notifications unseen leaves History's name alone (T356).
    expect(await page.locator("#tab-history").getAttribute("aria-label")).toBe("History");
    expect(await page.locator(".tabs .tab-icon svg").count()).toBe(4);
    // Folded, the rail keeps the icons alone.
    await page.keyboard.press("]");
    await until("the right panel is folded", foldedRight);
    expect(await shown(page.locator(".tabs .tab-label"))).toEqual([false, false, false, false]);
    expect(await shown(page.locator(".tabs .tab-icon"))).toEqual([true, true, true, true]);
    await page.keyboard.press("]");
    await until("the right panel is open again", async () => !(await foldedRight()));
    // The name of the tab chosen comes back once the panel has its width again, measured after the unfolding.
    await until("the chosen name back", async () => (await shown(names))[3] === true);
  });

  test("the right panel takes two widths, by its button or P then L, kept by the browser, and only in a wide window (T514)", async () => {
    const width = () =>
      page.locator("#panel-right").evaluate((p) => Math.round(p.getBoundingClientRect().width));
    const widen = page.locator("#panel-right button.widen");
    expect(await width()).toBe(340);
    expect(await widen.getAttribute("aria-pressed")).toBe("false");
    expect(await widen.getAttribute("aria-label")).toBe("Widen the side panel");
    await widen.click();
    // 40 % of a window of 1440: 576, under the 600 it never passes.
    await until("the panel is wide", async () => (await width()) === 576);
    expect(await widen.getAttribute("aria-pressed")).toBe("true");
    expect(await widen.getAttribute("aria-label")).toBe("Narrow the side panel");
    expect(await page.evaluate(() => localStorage.getItem("sideco.wide-right"))).toBe("true");
    await page.reload();
    await until("still wide once reloaded", async () => (await width()) === 576);
    await page.locator(".canvas").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("p");
    await page.keyboard.press("l");
    await until("normal again by P then L", async () => (await width()) === 340);
    expect(await page.evaluate(() => localStorage.getItem("sideco.wide-right"))).toBe("false");
    // A narrow window has no room for it: the button goes.
    await page.setViewportSize({ width: 1024, height: 800 });
    try {
      await until("no button in a narrow window", async () => !(await widen.isVisible()));
    } finally {
      await page.setViewportSize({ width: 1440, height: 900 });
    }
  });

  test("in a narrow window, a card chosen unfolds its detail, and folds it back once left", async () => {
    await page.locator("#tab-session").click();
    await page.setViewportSize({ width: 1024, height: 800 });
    try {
      await until("the narrow window folds the panel", foldedRight);
      await card(placed).click();
      await until("the panel unfolds for the card", async () => !(await foldedRight()));
      expect(await page.locator("#tab-detail").getAttribute("aria-selected")).toBe("true");
      await page.keyboard.press("Escape");
      await until("folded back once the card is left", foldedRight);
    } finally {
      await page.setViewportSize({ width: 1440, height: 900 });
    }
    await until("wide again, the panel is open", async () => !(await foldedRight()));
  });

  test("in a narrow window, stepping down in History with a card chosen keeps the panel open and the keyboard in it (T294)", async () => {
    await page.locator("#tab-session").click();
    await page.setViewportSize({ width: 1024, height: 800 });
    try {
      await until("the narrow window folds the panel", foldedRight);
      await card(placed).click();
      await until("the panel unfolds for the card", async () => !(await foldedRight()));
      await page.locator("#tab-history").click();
      const firstMoment = page.locator(".history-list button").first();
      await firstMoment.waitFor({ state: "visible" });
      await firstMoment.focus();
      await page.keyboard.press("ArrowDown");
      await until("the history stepped to the past", () => page.locator(".banner").isVisible());
      expect(await foldedRight()).toBe(false);
      expect(await page.evaluate(() => document.activeElement?.closest(".history-list") !== null)).toBe(true);
    } finally {
      const back = page.locator(".banner button");
      if (await back.isVisible()) await back.click();
      await page.setViewportSize({ width: 1440, height: 900 });
    }
    await until("wide again, the panel is open", async () => !(await foldedRight()));
  });

  test("a card chosen from Notes or History leaves the reader there; from Session it opens Detail, then gives Session back", async () => {
    const on = async (id: string) =>
      (await page.locator(`#tab-${id}`).getAttribute("aria-selected")) === "true";
    const selected = async () => ((await card(placed).getAttribute("class")) ?? "").includes("is-selected");
    for (const reading of ["history", "notes"]) {
      await page.locator(`#tab-${reading}`).click();
      await card(placed).click();
      await until("the card is chosen", selected);
      expect(await on(reading)).toBe(true);
      await page.keyboard.press("Escape");
      await until("the card is left", async () => !(await selected()));
      expect(await on(reading)).toBe(true);
    }
    await page.locator("#tab-session").click();
    await card(placed).click();
    await until("Detail opened from Session", () => on("detail"));
    await page.keyboard.press("Escape");
    await until("Session given back", () => on("session"));
  });
});

describe("the board from the keyboard", () => {
  const focused = () => page.evaluate(() => document.activeElement?.getAttribute("data-id") ?? null);

  test("the board is one Tab stop, and the arrows go from card to card", async () => {
    // A fresh page, no card chosen yet: Tab enters at the first card read, top left.
    await page.reload();
    await page.locator("g.card").first().waitFor();
    expect(await page.locator('g.card[tabindex="0"]').count()).toBe(1);
    const first = await page.locator('g.card[tabindex="0"]').getAttribute("data-id");
    const topLeft = await page.evaluate(() => {
      const at = (g: Element) =>
        (g.getAttribute("style") ?? "").match(/translate\(([-\d.]+)px, ([-\d.]+)px\)/);
      return (
        [...document.querySelectorAll("g.card")]
          .map((g) => ({ id: g.getAttribute("data-id"), x: Number(at(g)?.[1]), y: Number(at(g)?.[2]) }))
          .sort((a, b) => Math.round(a.x) - Math.round(b.x) || a.y - b.y)[0]?.id ?? null
      );
    });
    expect(first).toBe(topLeft);
    // The way there skips the header and the palette.
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement?.className)).toBe("skip");
    await page.keyboard.press("Enter");
    expect(await focused()).toBe(first);
    for (const key of ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"]) {
      await page.keyboard.press(key);
      if ((await focused()) !== first) break;
    }
    const now = await focused();
    expect(now).not.toBeNull();
    expect(now).not.toBe(first);
    // Tab enters the board where the keyboard left it.
    expect(await card(now ?? "").getAttribute("tabindex")).toBe("0");
    expect(await page.locator('g.card[tabindex="0"]').count()).toBe(1);
  });

  test("a card chosen by a click goes along with the arrows: one card is marked, never two", async () => {
    const first = (await page.locator("g.card").first().getAttribute("data-id")) ?? "";
    await card(first).click();
    await until(
      "the card is chosen",
      async () => (await card(first).getAttribute("aria-pressed")) === "true",
    );
    for (const key of ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"]) {
      await page.keyboard.press(key);
      if ((await focused()) !== first) break;
    }
    const now = await focused();
    expect(now).not.toBe(first);
    await until(
      "the choice follows the keyboard",
      async () =>
        (await page.locator('g.card[aria-pressed="true"]').count()) === 1 &&
        (await card(now ?? "").getAttribute("aria-pressed")) === "true",
    );
    expect(await page.locator("g.card.is-selected").count()).toBe(1);
    // The panel reads the card the keyboard is on.
    expect(await page.locator(".card-panel h2").textContent()).toContain(now ?? "");
    await page.keyboard.press("Escape");
  });

  test("`/` finds a card by its id, and Esc leaves the keyboard on it", async () => {
    const id = (await page.locator("g.card").first().getAttribute("data-id")) ?? "";
    await page.locator(".canvas").click({ position: { x: 4, y: 4 } });
    const shut = await page.locator(".canvas").boundingBox();
    await page.keyboard.press("/");
    const field = page.locator(".find-bar input");
    await field.waitFor({ state: "visible" });
    // The bar lies over the board: the board keeps its place and its width (T212).
    expect(await page.locator(".canvas").boundingBox()).toEqual(shut);
    await field.fill(id.toLowerCase());
    // The count names the card found: a screen reader hears which one, not just how many.
    expect(await page.locator(".find-count").textContent()).toMatch(new RegExp(`^1 / \\d+ · ${id} \\S`));
    expect(await card(id).getAttribute("class")).toContain("is-pointed");
    await field.press("Escape");
    await page.locator(".find-bar").waitFor({ state: "hidden" });
    expect(await focused()).toBe(id);
  });

  test("Esc with no card found here gives the keyboard back where it was (S471, T557)", async () => {
    const id = (await page.locator("g.card").first().getAttribute("data-id")) ?? "";
    await card(id).focus();
    await page.keyboard.press("/");
    const field = page.locator(".find-bar input");
    await field.waitFor({ state: "visible" });
    await field.press("Escape");
    await page.locator(".find-bar").waitFor({ state: "hidden" });
    expect(await focused()).toBe(id);
    // Words no card of this board holds: the keyboard is not left on nothing either.
    await page.keyboard.press("/");
    await field.fill("zzz-nowhere");
    await field.press("Escape");
    await page.locator(".find-bar").waitFor({ state: "hidden" });
    expect(await focused()).toBe(id);
  });

  test("`?` lists the keys of the page", async () => {
    await page.keyboard.press("?");
    const sheet = page.locator("dialog.keys");
    await sheet.waitFor({ state: "visible" });
    expect(await sheet.locator("kbd", { hasText: "Shift + ← → ↑ ↓" }).count()).toBe(1);
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "hidden" });
  });
});

describe("the board for who cannot see it", () => {
  const BOARD = "lecture";
  const FLOWING = "lecture-flow";
  const labels = () =>
    page.evaluate(() =>
      [...document.querySelectorAll(".layer-cards > g.card-group")].map((group) => ({
        label: group.getAttribute("aria-label"),
        role: group.getAttribute("role"),
        ids: [...group.querySelectorAll("g.card")].map((g) => g.getAttribute("data-id")),
      })),
    );

  let [finished, after, before] = ["", "", ""];

  test("a board's page has one h1, its title, heard not seen; the palette's region is named (S471, T559, T560)", async () => {
    const title = await page.locator(".board-picker .board-title").textContent();
    // As heard: the home page's h1 is in the page, hidden while a board is shown.
    const heading = page.getByRole("heading", { level: 1 });
    expect(await heading.count()).toBe(1);
    expect(await heading.textContent()).toBe(title);
    expect(await heading.getAttribute("class")).toContain("said-only");
    // The two side regions are told apart: the palette by its name.
    expect(await page.locator("aside#panel-left").getAttribute("aria-label")).toBe("Cards to add");
  });

  test("cards are read lane by lane, each lane a named group, whatever the order they were made in", async () => {
    [finished, after, before] = await agent(
      `board new "Lecture" --format kanban --id ${BOARD}\nadd task "Fini" --lane done\nadd task "Après" --lane todo\nadd task "Avant" --lane todo`,
    );
    await page.locator(".board-picker select").selectOption(BOARD);
    await card(before).waitFor();
    // Made last, it sits at the top of To do, so it is read first.
    await agent(`move ${before} --lane todo --before ${after}`, BOARD);
    await until("Avant is read before Après", async () => (await labels())[0]?.ids?.[0] === before);
    expect(await labels()).toEqual([
      { label: "To do", role: "group", ids: [before, after] },
      { label: "Done", role: "group", ids: [finished] },
    ]);
    expect(await page.locator('g.card[tabindex="0"]').getAttribute("data-id")).toBe(before);
  });

  test("a card moved by the keyboard joins its new group, and the keyboard stays on it", async () => {
    await card(before).focus();
    await page.keyboard.press("Shift+ArrowRight");
    await until("Avant moved to Doing", async () => (await labels()).some((g) => g.label === "Doing"));
    expect(await page.evaluate(() => document.activeElement?.getAttribute("data-id"))).toBe(before);
    expect((await labels()).find((g) => g.label === "Doing")?.ids).toEqual([before]);
  });

  test("Undo is said, with what it took back", async () => {
    await page.keyboard.press("Control+z");
    await until("Avant is back in To do", async () => (await labels())[0]?.ids?.includes(before) === true);
    await page.locator(".spoken", { hasText: /^Undone: / }).waitFor({ state: "attached" });
    await page.keyboard.press("Control+Shift+z");
    await page.locator(".spoken", { hasText: "Done again" }).waitFor({ state: "attached" });
  });

  test("on a flow, a card tells where it leads and where it comes from, branches named", async () => {
    const [receive, stock, ship] = await agent(
      `board new "Lecture flow" --format flow --id ${FLOWING}\nadd step "Recevoir" --alias r\nadd decision "En stock ?" --from @r --alias d\nadd step "Expédier" --from @d --edge oui`,
    );
    await page.locator(".board-picker select").selectOption(FLOWING);
    await card(stock).waitFor();
    expect(await card(stock).getAttribute("aria-description")).toBe(
      `leads to ${ship} Expédier (oui) · comes from ${receive} Recevoir`,
    );
    // Shift and an arrow move the card a little that way, and the flow goes Snap (S344); the ear hears where.
    const before = await settled(stock);
    await card(stock).focus();
    await page.keyboard.press("Shift+ArrowRight");
    await page.locator(".spoken", { hasText: `${stock} moved to` }).waitFor({ state: "attached" });
    expect((await settled(stock)).x).toBeGreaterThan(before.x + 8);
    expect((await workspace()).boards.find((b) => b.id === FLOWING)?.byHand).toBe(true);
    await agent(`board rm ${FLOWING}\nboard rm ${BOARD}`);
    await until("the page has left the boards removed", async () => {
      const shown = await page.locator(".board-picker select").inputValue();
      return shown !== BOARD && shown !== FLOWING;
    });
  });
});

describe("undoing a gesture Claude changed since (B8)", () => {
  const BOARD = "ecrase";
  const undo = () => page.locator(".undo button").first();
  const ask = () => page.locator("dialog.undo-ask");
  const labelOf = async (id: string): Promise<string | undefined> => (await elementOf(BOARD, id))?.label;
  const offered = (): Promise<void> => until("Undo is offered", async () => !(await undo().isDisabled()));
  const renameOnPage = async (id: string, text: string): Promise<void> => {
    await card(id).dblclick();
    await typeInEditor(text);
    await until(`${id} renamed on the page`, async () => (await labelOf(id)) === text);
  };

  let [first, second] = ["", ""];

  test("the page asks first; Escape leaves everything as it was", async () => {
    [first, second] = await agent(
      `board new "Écrase" --id ${BOARD}\nadd event "Avant" --col 1\nadd event "Deux" --col 2`,
    );
    await page.locator(".board-picker select").selectOption(BOARD);
    await card(first).getByText("Avant").waitFor();
    await renameOnPage(first, "À moi");
    await agent(`rename ${first} "À Claude"`, BOARD);
    await card(first).getByText("À Claude").waitFor();
    await offered();
    await undo().click();
    await ask().waitFor({ state: "visible" });
    expect(await ask().locator("h2").textContent()).toBe("Claude changed it since. Undo anyway?");
    expect(await ask().textContent()).toContain(`Claude renames ${first} to “À Claude”`);
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Keep Claude's change");
    const before = (await workspace()).seq;
    await page.keyboard.press("Escape");
    await ask().waitFor({ state: "hidden" });
    expect((await workspace()).seq).toBe(before);
    expect(await undo().isDisabled()).toBe(false);
  });

  test("Undo anyway brings the old label back over Claude's", async () => {
    await undo().click();
    await ask().getByRole("button", { name: "Undo anyway" }).click();
    await until("the old label is back", async () => (await labelOf(first)) === "Avant");
    await ask().waitFor({ state: "hidden" });
  });

  test("keeping Claude's change takes the gesture off the Undo list, with no error shown", async () => {
    await renameOnPage(second, "Moi");
    await agent(`rename ${second} "Le sien"`, BOARD);
    await card(second).getByText("Le sien").waitFor();
    await undo().click();
    await ask().getByRole("button", { name: "Keep Claude's change" }).click();
    await ask().waitFor({ state: "hidden" });
    // The rename of the first card was already taken back: with the second's gone too, nothing is left to undo.
    await until("the gesture left the Undo list", async () => await undo().isDisabled());
    expect(await labelOf(second)).toBe("Le sien");
    expect(await page.locator(".toast", { hasText: "refused" }).count()).toBe(0);
  });

  test("a card Claude removed since offers only to keep its change", async () => {
    const [third] = await agent('add event "Trois" --col 3', BOARD);
    await card(third).waitFor();
    await renameOnPage(third, "Mien");
    await agent(`rm ${third}`, BOARD);
    await card(third).waitFor({ state: "detached" });
    await offered();
    await undo().click();
    await ask().waitFor({ state: "visible" });
    expect(await ask().getByRole("button", { name: "Undo anyway" }).count()).toBe(0);
    await ask().getByRole("button", { name: "Keep Claude's change" }).click();
    await ask().waitFor({ state: "hidden" });
    await agent(`board rm ${BOARD}`);
  });
});

describe("adding from the keyboard", () => {
  const BOARD = "ajout-clavier";
  const active = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      return {
        id: el?.getAttribute("data-id") ?? null,
        tag: el?.tagName ?? null,
        cls: el?.className ?? null,
      };
    });
  let [first, above] = ["", ""];

  test("on an empty board, « Skip to the board » leads to the cards one can add", async () => {
    await agent(`board new "Ajout clavier" --format kanban --id ${BOARD}`);
    await page.locator(".board-picker select").selectOption(BOARD);
    await until("the board is shown, empty", async () => (await page.locator("g.card").count()) === 0);
    await page.locator(".skip").focus();
    await page.keyboard.press("Enter");
    expect(await active()).toMatchObject({ tag: "BUTTON", cls: "type" });
  });

  test("the card just added has the keyboard, not the page", async () => {
    first = mint(await workspace(), "S");
    await page.keyboard.press("Enter");
    await typeInEditor("Premier");
    await card(first).waitFor();
    await until("the keyboard is on the card", async () => (await active()).id === first);
    expect(await page.locator('g.card[tabindex="0"]').getAttribute("data-id")).toBe(first);
  });

  const lanes = () =>
    page.evaluate(() =>
      Object.fromEntries(
        [...document.querySelectorAll(".layer-cards > g.card-group")].map((group) => [
          group.getAttribute("aria-label"),
          [...group.querySelectorAll("g.card")].map((g) => g.getAttribute("data-id")),
        ]),
      ),
    );

  test("Alt and an arrow add a card of its kind beside the focused one, and give it the keyboard", async () => {
    const right = mint(await workspace(), "S");
    await card(first).focus();
    await page.keyboard.press("Alt+ArrowRight");
    await typeInEditor("À droite");
    await card(right).waitFor();
    await until("the keyboard is on the card added", async () => (await active()).id === right);
    expect(await lanes()).toEqual({ "To do": [first], Doing: [right] });

    above = mint(await workspace(), "S");
    await card(first).focus();
    await page.keyboard.press("Alt+ArrowUp");
    await typeInEditor("Au-dessus");
    await card(above).waitFor();
    expect((await lanes())["To do"]).toEqual([above, first]);
  });

  test("one Undo takes the card added beside back", async () => {
    await page.keyboard.press("Control+z");
    await card(above).waitFor({ state: "detached" });
    expect((await lanes())["To do"]).toEqual([first]);
    await agent(`board rm ${BOARD}`);
    await leftBoard(BOARD);
  });
});

describe("Claude waits for the human", () => {
  const BOARD = "attente";
  const pill = () => page.locator(`.bottom .waits button[data-board="${BOARD}"]`);

  test("a pill at the foot of the page says so, from another board too, and leads to the board", async () => {
    const elsewhere = await page.locator(".board-picker select").inputValue();
    expect(elsewhere).not.toBe(BOARD);
    const [sent] = await agent(
      `board new "Attente" --id ${BOARD}\nadd event "Devis envoyé" --col 1\npass "Ton avis sur le devis ?"`,
    );
    await page.locator(".board-picker select").selectOption(elsewhere);
    await pill().waitFor();
    // Other boards of this run may wait too: they are counted after the name.
    expect(await pill().textContent()).toStartWith("Claude waits · Attente");
    expect(await pill().getAttribute("title")).toBe("Ton avis sur le devis ?");
    // The tab says it too, for who looks at another one.
    expect(await page.title()).toStartWith("● Claude waits for you · ");
    // At the foot of the page, with what is said to Claude (S336): the top is the board's, the foot the agents'.
    expect(await pill().evaluate((button) => button.closest("footer .bottom-claude") !== null)).toBe(true);
    expect(await page.locator("footer .bottom-claude .status").count()).toBe(1);
    expect(await page.locator("header .status, header .waits, header .session-picker").count()).toBe(0);
    // In a window of middling width, what Claude does shortens: Send to Claude stays whole and in the window.
    await page.setViewportSize({ width: 1100, height: 800 });
    try {
      const fits = await page.evaluate(() => {
        const send = document.querySelector(".pass button")?.getBoundingClientRect();
        const group = document.querySelector(".bottom-claude")?.getBoundingClientRect();
        const foot = document.querySelector("footer.bottom")?.getBoundingClientRect();
        return (
          !!send && !!group && !!foot && send.right <= window.innerWidth && group.width <= foot.width * 0.41
        );
      });
      expect(fits).toBe(true);
    } finally {
      await page.setViewportSize({ width: 1440, height: 900 });
    }
    await shot("22-claude-waits");

    await pill().click();
    await card(sent).getByText("Devis envoyé").waitFor();
    expect(await pill().textContent()).toStartWith("Claude waits for you");
    // Pressed, the pill says why: Claude's words, on the board they are about.
    await until("the words are said", async () =>
      ((await page.locator(".toast").textContent()) ?? "").includes("Your turn: Ton avis sur le devis ?"),
    );
  });

  test("with Claude listening for the answer, the pill and the tab say it is blocked", async () => {
    // Nothing is left to tell: the wait that follows is a real one.
    await fetch(`${running.url}/api/changes?session=${SESSION}&ack=1`);
    const listening = fetch(`${running.url}/api/wait?session=${SESSION}&timeout=20000`).then((response) =>
      response.json(),
    );
    await page.locator(".bottom .waits button.is-blocked").waitFor();
    expect(await pill().textContent()).toStartWith("Claude is blocked on you");
    expect(await page.title()).toBe("● Claude is blocked on you · Attente · Sideco");
    await shot("24-claude-blocked");
    await page.locator(".turn button", { hasText: "Send to Claude" }).click();
    await listening;
    await pill().waitFor({ state: "detached" });
    expect(await page.title()).toBe("Attente · Sideco");
  });

  test("handing the turn back ends the wait", async () => {
    await agent('pass "Encore une question"', BOARD);
    await pill().waitFor();
    await page.locator(".turn button", { hasText: "Send to Claude" }).click();
    await pill().waitFor({ state: "detached" });
  });
});

describe("an editor kept while the board changes under it", () => {
  const BOARD = "garde";
  const editor = () => page.locator(".card-editor");
  const labelOf = async (id: string): Promise<string | undefined> => (await elementOf(BOARD, id))?.label;

  let [first, second, third] = ["", "", ""];

  test("Claude adds a card and renames another while a label is typed: the words stay, and are saved", async () => {
    [first, second] = await agent(
      `board new "Garde" --id ${BOARD}\nadd event "Première" --col 1\nadd event "Seconde" --col 2`,
    );
    await page.locator(".board-picker select").selectOption(BOARD);
    await card(first).getByText("Première").waitFor();
    await card(first).dblclick();
    await editor().fill("En cours de frappe");
    [third] = await agent(
      `add event "Arrivée entre-temps" --col 3\nrename ${second} "Renommée par Claude"`,
      BOARD,
    );
    await card(third).waitFor();
    await card(second).getByText("Renommée par Claude").waitFor();
    expect(await editor().isVisible()).toBe(true);
    expect(await editor().inputValue()).toBe("En cours de frappe");
    expect(await editor().evaluate((field) => field === document.activeElement)).toBe(true);
    await editor().press("Enter");
    await until("the label typed is saved", async () => (await labelOf(first)) === "En cours de frappe");
  });

  test("Claude renames the very card being edited: what the human types is kept, and wins", async () => {
    await card(second).dblclick();
    await editor().fill("Mon libellé");
    await agent(`rename ${second} "Celui de Claude"`, BOARD);
    await until(
      "Claude's name reached the journal",
      async () => (await labelOf(second)) === "Celui de Claude",
    );
    expect(await editor().inputValue()).toBe("Mon libellé");
    await editor().press("Enter");
    await until("the human's label is saved", async () => (await labelOf(second)) === "Mon libellé");
  });

  test("Claude removes the card being edited: the words are not lost without a word", async () => {
    await card(third).dblclick();
    await editor().fill("Trop tard");
    await agent(`rm ${third}`, BOARD);
    await card(third).waitFor({ state: "detached" });
    await editor().waitFor({ state: "hidden" });
    await page.locator(".toast", { hasText: "Trop tard" }).waitFor();
  });
});

describe("a save the companion does not answer", () => {
  const BOARD = "envoi";
  const editor = () => page.locator(".card-editor");

  test("the page says it is saving, and a failed save gives the words back to the editor", async () => {
    const [before] = await agent(`board new "Envoi" --id ${BOARD}\nadd event "Avant" --col 1`);
    await page.locator(".board-picker select").selectOption(BOARD);
    await card(before).getByText("Avant").waitFor();
    const held: import("playwright-core").Route[] = [];
    await page.route("**/api/commands", (route) => void held.push(route));
    await card(before).dblclick();
    await editor().fill("Après");
    await editor().press("Enter");
    // Held: the words stay on screen, not editable, and the page says it is saving.
    await status().filter({ hasText: "Saving…" }).waitFor();
    expect(await editor().isVisible()).toBe(true);
    expect(await editor().getAttribute("aria-busy")).toBe("true");
    expect(await editor().inputValue()).toBe("Après");
    await until("the post left", async () => held.length === 1);
    await held[0]?.abort("connectionrefused");
    // Failed: the words come back to the editor, editable, and the page says why, until a save goes through (T89).
    await page.locator(".error-bar", { hasText: "nothing was saved" }).waitFor();
    // The browser logs the refusal this test staged; that one line is not a fault of the page.
    const staged = problems.indexOf("console: Failed to load resource: net::ERR_CONNECTION_REFUSED");
    if (staged >= 0) problems.splice(staged, 1);
    expect(await editor().getAttribute("aria-busy")).toBeNull();
    expect(await editor().inputValue()).toBe("Après");
    expect(await editor().evaluate((field) => field === document.activeElement)).toBe(true);
    await status().filter({ hasNotText: "Saving…" }).waitFor();
    await page.unroute("**/api/commands");
    await editor().press("Enter");
    await until(
      "the label is saved once the companion answers",
      async () => (await elementOf(BOARD, before))?.label === "Après",
    );
    await editor().waitFor({ state: "hidden" });
    await page.locator(".error-bar").waitFor({ state: "hidden" });
    await agent(`board rm ${BOARD}`);
  });
});

describe("the card of a discussion, pointed while the reader is on it", () => {
  test("a discussion closed while the pointer rests on it lets go of its card: no ring is left on it (T424)", async () => {
    const [on, note] = await agent(
      'board new "Anneau" --id anneau\nadd event "Livré" --col 1 --alias l\nnote "Qui livre ?" --on @l',
    );
    await page.locator(".board-picker select").selectOption("anneau");
    await page.locator("#tab-notes").click();
    const thread = page.locator(`.notes .thread[data-thread="${note}"]`);
    await thread.hover();
    await until(
      "the card is pointed",
      async () => (await page.locator(`g.card.is-pointed[data-id="${on}"]`).count()) === 1,
    );
    // Closed by Claude while the pointer rests on it: the discussion leaves the list from under it.
    await agent(`resolve ${note}`, "anneau");
    await thread.waitFor({ state: "detached" });
    await until(
      "no card is pointed any more",
      async () => (await page.locator("g.card.is-pointed").count()) === 0,
    );
    await page.mouse.move(0, 0);
    await agent("board rm anneau");
    await leftBoard("anneau");
  });
});

describe("the human's words being written, as Claude sees them (T449)", () => {
  /** Where the human writes, as Claude is told it when it asks. */
  const writing = async (): Promise<string> =>
    ((await (await fetch(`${running.url}/api/changes?session=${SESSION}`)).json()) as { writing?: string })
      .writing ?? "";

  test("a thread the human is replying in is told to Claude, who cannot close it until they are done", async () => {
    const [, who] = await agent(
      `board new "Plume" --id plume\nadd event "Livré" --col 1 --alias l\nnote "Qui livre ?" --on @l`,
    );
    await page.locator(".board-picker select").selectOption("plume");
    await page.locator("#tab-notes").click();
    const reply = page.locator(`.notes .thread[data-thread="${who}"] .thread-reply [name^=reply-]`);
    await reply.fill("Le transp");
    // Said when Claude asks, apart from the news: what wakes Claude stays quiet while the human types.
    await until("Claude is told where the human writes", async () =>
      (await writing()).includes(`the human is writing: a reply on ${who} (board plume)`),
    );
    await expect(agent(`resolve ${who}`, "plume")).rejects.toThrow(`the human is writing a reply on ${who}`);
    // Left for the board, the words stay in the field: they are no longer being written.
    await reply.press("Escape");
    await until("no longer written", async () => (await writing()) === "");
    await agent(`resolve ${who}`, "plume");
    await agent("board rm plume");
  });

  test("a note written on a card, from its sheet or by N, is told as a note on that card (T552)", async () => {
    const [placed] = await agent(`board new "Encre" --id encre\nadd event "Payé" --col 1`);
    try {
      await page.locator(".board-picker select").selectOption("encre");
      await card(placed ?? "").click();
      await card(placed ?? "").focus();
      await page.keyboard.press("v");
      const field = page.locator('.card-sheet [name="note"]');
      await field.fill("Qui paie");
      await until("Claude is told the note is on the card", async () =>
        (await writing()).includes(`the human is writing: a note on ${placed} (board encre)`),
      );
      await field.fill("");
      await until("no longer written", async () => (await writing()) === "");
      await page.keyboard.press("Escape");
      await card(placed ?? "").focus();
      await page.keyboard.press("n");
      // Written on the board, by N, a note on the card is told so too, not as its title.
      await page.keyboard.type("Par carte");
      await until("Claude is told the note by N is on the card", async () =>
        (await writing()).includes(`the human is writing: a note on ${placed} (board encre)`),
      );
    } finally {
      await page.keyboard.press("Escape");
      await agent("board rm encre");
      await leftBoard("encre");
    }
  });
});

describe("a reply handed over in one chord (T208)", () => {
  test("⌘↵ in a note's reply sends the reply, then hands the turn to Claude", async () => {
    const [, who] = await agent(
      `board new "Accord" --id accord\nadd event "Livré" --col 1 --alias l\nnote "Qui livre ?" --on @l`,
    );
    await page.locator(".board-picker select").selectOption("accord");
    await page.locator("#tab-notes").click();
    const reply = page.locator(`.notes .thread[data-thread="${who}"] .thread-reply [name^=reply-]`);
    await reply.fill("Le transporteur");
    await reply.press("ControlOrMeta+Enter");
    await until("the reply and the hand-over are both recorded", async () => {
      const board = (await workspace()).boards.find((b) => b.id === "accord");
      const replied = board?.notes.some((n) => n.text === "Le transporteur") ?? false;
      return replied && board?.turn?.to === "agent";
    });
    expect(await reply.inputValue()).toBe("");
    await agent("board rm accord");
  });

  test("a click in the reply of a card's last note shows the card, and the notes stay where they were (T408)", async () => {
    const lines = ['board new "Saut" --id saut', 'add event "Carte" --col 1 --alias c'];
    for (let i = 1; i <= 6; i++) lines.push(`note "Question ${i} ${"mot ".repeat(40)}" --on @c`);
    const [, ...threads] = await agent(lines.join("\n"));
    await page.setViewportSize({ width: 1200, height: 600 });
    try {
      await page.locator(".board-picker select").selectOption("saut");
      await page.locator("#tab-notes").click();
      await openThread(threads.at(-1) ?? "");
      const field = page.locator(
        `.notes .thread[data-thread="${threads.at(-1)}"] .thread-reply [name^=reply-]`,
      );
      await field.scrollIntoViewIfNeeded();
      const scrolled = () => page.locator("section.notes").evaluate((n) => n.scrollTop);
      const before = await scrolled();
      expect(before).toBeGreaterThan(0);
      await field.click();
      await until(
        "the card of the note is chosen",
        async () => (await page.locator(".notes .thread.is-current").count()) === 6,
      );
      expect(await scrolled()).toBe(before);
      expect(await field.evaluate((f) => f === document.activeElement)).toBe(true);
    } finally {
      await page.setViewportSize({ width: 1440, height: 900 });
      await agent("board rm saut");
      await leftBoard("saut");
    }
  });

  test("⌘↵ in an empty reply hands the turn to Claude, with nothing to send first (T407)", async () => {
    const [, who] = await agent(
      `board new "Accord vide" --id accord-vide\nadd event "Livré" --col 1 --alias l\nnote "Qui livre ?" --on @l`,
    );
    await page.locator(".board-picker select").selectOption("accord-vide");
    await page.locator("#tab-notes").click();
    const reply = page.locator(`.notes .thread[data-thread="${who}"] .thread-reply [name^=reply-]`);
    const board = async () => (await workspace()).boards.find((b) => b.id === "accord-vide");
    // As after Enter sent a reply, or on reaching the field: it is empty, and the chord still hands over.
    await reply.focus();
    await page.keyboard.press("ControlOrMeta+Enter");
    await until("the turn is Claude's", async () => (await board())?.turn?.to === "agent");
    await agent("board rm accord-vide");
    await leftBoard("accord-vide");
  });
});

describe("every board at a glance (T90)", () => {
  const tile = (title: string) =>
    page.locator(".home .board-tile").filter({ has: page.getByText(title, { exact: true }) });

  test("the home page shows each board with its workshop, its cards and its open notes, and opens one", async () => {
    await agent(
      `board new "Sprint du jeudi" --format kanban --id jeudi\nadd task "Livrer" --lane todo\nadd task "Tester" --lane todo`,
    );
    await agent(
      `board new "Parcours client" --format flow --id parcours\nadd step "Commander" --alias c\nnote "Et le retour ?" --on @c`,
    );
    await page.locator(".brand").click();
    await page.locator(".home .board-tile").first().waitFor();
    expect(new URL(page.url()).hash).toBe("#/boards");
    expect(await page.locator(".board-picker select").inputValue()).toBe("");
    expect(await tile("Sprint du jeudi").locator(".board-format").textContent()).toBe("Kanban");
    expect(await tile("Sprint du jeudi").locator(".board-counts").textContent()).toBe("2 cards");
    expect(await tile("Parcours client").locator(".board-counts").textContent()).toBe("1 card · 1 open note");
    expect(await page.locator(".home .formats .format").count()).toBeGreaterThan(0);

    // Claude creating a board while the reader looks at them all does not take them away.
    await agent(`board new "Rétro" --format retro --id retro-home`);
    await tile("Rétro").waitFor();
    expect(new URL(page.url()).hash).toBe("#/boards");

    await tile("Sprint du jeudi").click();
    await page.locator("g.card", { hasText: "Livrer" }).waitFor();
    expect(new URL(page.url()).hash).toBe("#/b/jeudi");
    expect(await page.locator(".board-picker select").inputValue()).toBe("jeudi");
    await page.locator(".board-picker select").selectOption("");
    await tile("Parcours client").waitFor();
    await agent("board rm jeudi\nboard rm parcours\nboard rm retro-home");
  });
});

describe("what the page said, kept at the head of History (T89, T356)", () => {
  const BOARD = "avis";
  const tab = () => page.locator("#tab-history");
  const items = () => page.locator(".notices-list li");

  let [one, two] = ["", ""];

  test("a notice said over an offer leaves the offer in History's Notifications, still pressable", async () => {
    [one, two] = await agent(
      `board new "Avis" --id ${BOARD}\nadd event "Un" --col 1\nadd event "Deux" --col 2`,
    );
    await page.locator(".board-picker select").selectOption(BOARD);
    // What earlier tests had said, seen: from here the tab counts afresh.
    await tab().click();
    await page.locator("#tab-session").click();
    await card(one).focus();
    await page.keyboard.press("Delete");
    await page.locator(".toast", { hasText: `${one} removed.` }).waitFor();
    // Claude speaks over it: the toast says Claude's words, the tab keeps both.
    await agent(`board new "Ailleurs" --id ailleurs`);
    await page.locator(".toast", { hasText: "Claude created the board" }).waitFor();
    await tab().locator(".tab-count", { hasText: "2" }).waitFor();
    await tab().click();
    expect(await items().nth(0).textContent()).toContain("Claude created the board “Ailleurs”");
    expect(await items().nth(1).textContent()).toContain(`${one} removed.`);
    await shot("62-notices-tab");
    // Seen: the count leaves the tab.
    await tab().locator(".tab-count").waitFor({ state: "hidden" });
    await items().nth(1).getByRole("button", { name: "Undo" }).click();
    await until("the card is back", async () => (await elementOf(BOARD, one)) !== undefined);
    // Taken, the offer leaves the list: the line stays, its button goes.
    await items().nth(1).getByRole("button").waitFor({ state: "detached" });
    await agent("board rm ailleurs");
    // Said once it lands: waited for here, so it does not speak over the next test's toast.
    await page.locator(".toast", { hasText: "Claude removed the board “Ailleurs”" }).waitFor();
  });

  test("an offer holds until the reader's next gesture, in the toast as in the tab", async () => {
    await card(two).focus();
    await page.keyboard.press("Delete");
    await page.locator(".toast button", { hasText: "Undo" }).waitFor();
    // Another gesture: Undo would now take that one back, so the offer leaves everywhere.
    await card(one).dblclick();
    await page.locator(".card-editor").fill("Un bis");
    await page.locator(".card-editor").press("Enter");
    await until("the rename is saved", async () => (await elementOf(BOARD, one))?.label === "Un bis");
    await page.locator(".toast button").waitFor({ state: "detached" });
    await tab().click();
    // The line is there, so its button's absence is the offer withdrawn, not the line left out.
    const removed = items().filter({ hasText: `${two} removed.` });
    expect(await removed.count()).toBe(1);
    expect(await removed.getByRole("button").count()).toBe(0);
    await agent(`board rm ${BOARD}`);
  });

  test("an error stays until dismissed, and the tab keeps it once", async () => {
    const [before] = await agent(`board new "Panne" --id panne\nadd event "Avant" --col 1`);
    await page.locator(".board-picker select").selectOption("panne");
    await card(before).getByText("Avant").waitFor();
    const errors = page.locator(".notices-list li.is-error");
    // Every notification, not the latest three, so the count reaches the earlier errors too.
    await tab().click();
    // Shown in full by its own state, not its words: aria-expanded says it.
    const more = page.locator(".notices-more");
    const expand = async (): Promise<void> => {
      if ((await more.isVisible()) && (await more.getAttribute("aria-expanded")) === "false")
        await more.click();
    };
    await expand();
    const already = await errors.count();
    await page.route("**/api/commands", (route) => void route.abort("connectionrefused"));
    await card(before).dblclick();
    await page.locator(".card-editor").fill("Après");
    await page.locator(".card-editor").press("Enter");
    const bar = page.locator(".error-bar", { hasText: "nothing was saved" });
    await bar.waitFor();
    const staged = problems.indexOf("console: Failed to load resource: net::ERR_CONNECTION_REFUSED");
    if (staged >= 0) problems.splice(staged, 1);
    await page.unroute("**/api/commands");
    await page.locator(".card-editor").press("Escape");
    // Claude's change repaints the page: the error is neither gone nor said again.
    const [during] = await agent(`add event "Pendant" --col 2`, "panne");
    await card(during).waitFor();
    expect(await bar.isVisible()).toBe(true);
    await tab().click();
    await expand();
    expect(await errors.count()).toBe(already + 1);
    await shot("63-error-bar");
    await bar.getByRole("button", { name: "Dismiss" }).click();
    await bar.waitFor({ state: "hidden" });
    if ((await more.getAttribute("aria-expanded")) === "true") await more.click();
    await agent("board rm panne");
  });

  test("more unseen than the latest three: History shows them all, so none is seen unshown (T356)", async () => {
    // On a board: from the list of boards, a board Claude creates is no toast.
    await agent(`board new "Quatre" --id quatre`);
    await page.locator(".board-picker select").selectOption("quatre");
    await tab().click();
    await page.locator("#tab-session").click();
    const ids = ["quatre-a", "quatre-b", "quatre-c", "quatre-d"];
    for (const id of ids) {
      await agent(`board new "${id}" --id ${id}`);
      await page.locator(".toast", { hasText: `“${id}”` }).waitFor();
    }
    await tab().locator(".tab-count", { hasText: "4" }).waitFor();
    await tab().click();
    const more = page.locator(".notices-more");
    expect(await more.getAttribute("aria-expanded")).toBe("true");
    expect(await items().count()).toBeGreaterThanOrEqual(4);
    await tab().locator(".tab-count").waitFor({ state: "hidden" });
    await more.click();
    await agent([...ids, "quatre"].map((id) => `board rm ${id}`).join("\n"));
  });
});

describe("many tabs open on the companion", () => {
  const BOARD = "onglets";

  // A browser keeps six connections per host. With one event stream per tab,
  // the sixth tab's writes queued behind the streams and never left.
  test("the seventh tab still writes at once, and every tab hears it", async () => {
    const [open] = await agent(`board new "Onglets" --id ${BOARD}\nadd event "Ouverte partout" --col 1`);
    const context = await browser.newContext();
    const tabs: Page[] = [];
    for (let i = 0; i < 7; i++) {
      const tab = await context.newPage();
      tab.setDefaultTimeout(4000);
      await tab.goto(`${running.url}/#/b/${BOARD}`);
      await tab.locator(`g.card[data-id="${open}"]`).waitFor();
      tabs.push(tab);
    }
    const last = tabs.at(-1) as Page;
    const answered = await last.evaluate(async (id) => {
      const started = performance.now();
      const response = await fetch("api/commands", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          actor: "human",
          commands: [{ kind: "rename", board: "", id, label: "" }],
        }),
        signal: AbortSignal.timeout(3000),
      }).catch(() => null);
      return { status: response?.status ?? "stalled", ms: performance.now() - started };
    }, open);
    // Refused for its empty label, but answered: the request reached the companion.
    expect(answered.status).toBe(400);
    expect(answered.ms).toBeLessThan(1000);
    const [seen] = await agent('add event "Vue partout" --col 2', BOARD);
    for (const tab of tabs) await tab.locator(`g.card[data-id="${seen}"]`).waitFor();
    await agent(`board rm ${BOARD}`);
    await context.close();
  });
});

describe("a column folded by its reader (S307)", () => {
  const fold = (lane: string) => page.locator(`.layer-heads .lane-fold[data-fold="${lane}"]`);
  const widthOf = async (lane: string) =>
    (
      await page
        .locator(`.layer-bands rect.lane-bg >> nth=${lane === "todo" ? 0 : lane === "doing" ? 1 : 2}`)
        .boundingBox()
    )?.width ?? 0;
  const foldedIn = () => page.evaluate(() => localStorage.getItem("sideco.lanes-folded"));

  test("folds into a narrow band with its count, opens by a click, and is kept in this browser", async () => {
    const [first, second, third] = await agent(
      'board new "Repli" --format kanban --id repli\nadd task "Brancher" --lane todo\nadd task "Écran" --lane doing\nadd task "Contrat" --lane doing',
    );
    await page.locator(".board-picker select").selectOption("repli");
    await card(third).waitFor();
    const open = await widthOf("doing");

    // Its button comes with the pointer on its heading; pressed, the column is a narrow band and its cards are put away.
    await page.locator(".layer-heads .lane-label", { hasText: /^Doing$/ }).hover();
    await fold("doing").click();
    await card(second).waitFor({ state: "detached" });
    expect(await card(third).count()).toBe(0);
    expect(await card(first).count()).toBe(1);
    expect(await widthOf("doing")).toBeLessThan(open / 3);
    expect(await fold("doing").getAttribute("aria-expanded")).toBe("false");
    expect(await fold("doing").getAttribute("aria-label")).toBe("Open the column Doing, 2 cards");
    expect(await foldedIn()).toBe('{"repli":["doing"]}');
    // The journal knows nothing of it: the fold is the reader's own.
    expect((await workspace()).boards.find((b) => b.id === "repli")?.elements.length).toBe(3);
    await page.waitForTimeout(300);
    await shot("68-lane-folded");

    // Kept through a reload of the page.
    await page.reload();
    await card(first).waitFor();
    expect(await card(second).count()).toBe(0);

    // A card Claude adds to it is counted, not shown.
    const [fourth] = await agent('add task "Recette" --lane doing --board repli');
    await until("the folded column counts four... three cards", async () =>
      ((await fold("doing").getAttribute("aria-label")) ?? "").includes("3 cards"),
    );
    expect(await card(fourth).count()).toBe(0);

    // A click anywhere on the band opens it again.
    await page.locator(".layer-bands rect.lane-bg[data-fold=doing]").click({ position: { x: 20, y: 200 } });
    await card(second).waitFor();
    expect(await foldedIn()).toBe("{}");

    // The keyboard folds it too, and stays on the button; a card chosen in a folded column opens it.
    await fold("doing").focus();
    await page.keyboard.press("Enter");
    await card(second).waitFor({ state: "detached" });
    await until("the keyboard is still on the button", async () =>
      fold("doing").evaluate((b) => b === document.activeElement),
    );
    // ⌘↵ on the button is the page's, not the column's: it stays folded.
    await page.keyboard.press("Control+Enter");
    await page.waitForTimeout(150);
    expect(await card(second).count()).toBe(0);
    await page.keyboard.press("/");
    await page.keyboard.type("Contrat");
    await page.keyboard.press("Enter");
    await card(third).waitFor();
    expect(await foldedIn()).toBe("{}");

    // Its name upright opens it too; and a card moved into a folded column by its keys opens it and keeps the keyboard.
    await page.keyboard.press("Escape");
    await page.locator(".layer-heads .lane-label", { hasText: /^Doing$/ }).hover();
    await fold("doing").click();
    await card(second).waitFor({ state: "detached" });
    await page.locator(".layer-heads .lane-label.is-upright").click();
    await card(second).waitFor();
    await page.locator(".layer-heads .lane-label", { hasText: /^Doing$/ }).hover();
    await fold("doing").click();
    await card(second).waitFor({ state: "detached" });
    await card(first).focus();
    await page.keyboard.press("Shift+ArrowRight");
    await card(second).waitFor();
    await until("the card moved keeps the keyboard", async () =>
      card(first).evaluate((g) => g === document.activeElement),
    );

    await page.keyboard.press("Escape");
    await agent("board rm repli");
    await leftBoard("repli");
  });

  test("C then Z folds a column, from its name or a card, and leaves the page whole; the keyboard stays on the column (T353)", async () => {
    const [, second] = await agent(
      'board new "Repli clavier" --format kanban --id repli-clavier\nadd task "Brancher" --lane todo\nadd task "Écran" --lane doing',
    );
    await page.locator(".board-picker select").selectOption("repli-clavier");
    await card(second).waitFor();
    await page.locator(".layer-heads .lane-label", { hasText: /^Doing$/ }).focus();
    // Z alone is no longer a gesture of the page: it folds nothing, nor goes zen.
    await page.keyboard.press("z");
    expect(await fold("doing").getAttribute("aria-expanded")).toBe("true");
    await page.keyboard.press("c");
    await page.keyboard.press("z");
    await card(second).waitFor({ state: "detached" });
    expect(await page.locator("#app").evaluate((a) => a.classList.contains("zen"))).toBe(false);
    expect(await fold("doing").getAttribute("aria-expanded")).toBe("false");
    await until("the keyboard on the folded column", async () =>
      page.evaluate(
        () => document.activeElement?.closest("[data-fold]")?.getAttribute("data-fold") === "doing",
      ),
    );
    // C then Z on it opens it again, the keyboard still there (T352); Enter does too.
    await page.keyboard.press("c");
    await page.keyboard.press("z");
    await card(second).waitFor();
    expect(await fold("doing").getAttribute("aria-expanded")).toBe("true");
    await until("the keyboard back on the fold", async () =>
      page.evaluate(() => document.activeElement?.classList.contains("lane-fold") ?? false),
    );
    await page.keyboard.press("c");
    await page.keyboard.press("z");
    await card(second).waitFor({ state: "detached" });
    await until("the keyboard on the fold again", async () =>
      page.evaluate(() => document.activeElement?.classList.contains("lane-fold") ?? false),
    );
    await page.keyboard.press("Enter");
    await card(second).waitFor();
    // From a card, its own column: once the card drawn anew holds the keyboard.
    await until("the keyboard on the card", async () => {
      await card(second).focus();
      return page.evaluate(
        (id) => document.activeElement?.closest("g.card")?.getAttribute("data-id") === id,
        second,
      );
    });
    await page.keyboard.press("c");
    await page.keyboard.press("z");
    await card(second).waitFor({ state: "detached" });
    await until("the keyboard on the column folded from its card", async () =>
      page.evaluate(
        () => document.activeElement?.closest("[data-fold]")?.getAttribute("data-fold") === "doing",
      ),
    );
    await page.keyboard.press("Enter");
    await card(second).waitFor();
    await agent("board rm repli-clavier");
    await leftBoard("repli-clavier");
  });
});

describe("a kanban's own lanes, from the page", () => {
  const BOARD = "colonnes";
  const lanes = async (): Promise<string[]> =>
    ((await workspace()).boards.find((b) => b.id === BOARD)?.laneOrder as string[] | undefined) ?? [
      "todo",
      "doing",
      "done",
    ];
  /** Where a heading is once it stays put: a lane restored, a panel folding or a scroll can still be moving it. */
  const heading = (name: string) =>
    steady(page.locator(".layer-heads .lane-label", { hasText: new RegExp(`^${name}$`) }), `heading ${name}`);

  let there = "";

  test("the edge between two headings offers a lane; named, it is added there", async () => {
    [there] = await agent(`board new "Colonnes" --format kanban --id ${BOARD}\nadd task "Là" --lane doing`);
    await page.locator(".board-picker select").selectOption(BOARD);
    await card(there).waitFor();
    const doing = await heading("Doing");
    // The label sits 14 px into its lane; the edge is the gap just left of the lane.
    await page.mouse.move(doing.x - 14 - 8, doing.y + doing.height / 2);
    const plus = page.locator('.sideco-board .add-here[data-type="lane"]');
    await plus.waitFor();
    expect(await plus.getAttribute("aria-label")).toBe("Add a column here");
    expect(await plus.getAttribute("data-before")).toBe("doing");
    await Bun.sleep(200);
    await shot("40-add-lane");
    await plus.click();
    await typeInEditor("Prêt");
    await until(
      "the lane is added before Doing",
      async () => (await lanes()).join() === "todo,lane-1,doing,done",
    );
    await page.locator(".layer-heads .lane-label", { hasText: /^Prêt$/ }).waitFor();
  });

  test("`?` on a kanban says what D does there, and what the mouse does to lanes", async () => {
    await card(there).focus();
    await page.keyboard.press("?");
    const sheet = page.locator("dialog.keys");
    await sheet.waitFor({ state: "visible" });
    expect(await sheet.locator("dd", { hasText: "Move the card to the last column" }).count()).toBe(1);
    expect(await sheet.locator("dd", { hasText: "← → a column, ↑ ↓ its place in its column" }).count()).toBe(
      1,
    );
    // The keys are under five headings (T282, T304): what a lane heading takes is said key by key.
    expect(await sheet.locator("h3").allTextContents()).toEqual([
      "Moving about",
      "Moving a card, adding one",
      "Changing a card",
      "The page",
      "A column heading",
      "With the mouse",
      "On a card",
    ]);
    expect(await sheet.locator("dd", { hasText: "Write its subtitle" }).count()).toBe(1);
    // The keys are those of the reader's keyboard, each drawn as one key, none wider than its column (T305).
    const drawn = await sheet.locator("dt kbd").evaluateAll((all) =>
      all.map((key) => ({
        text: key.textContent ?? "",
        fits:
          key.getBoundingClientRect().right <= (key.parentElement?.getBoundingClientRect().right ?? 0) + 1,
      })),
    );
    expect(drawn.filter((key) => !key.fits)).toEqual([]);
    expect(drawn.filter((key) => /⌘.*Ctrl| or |\S\+\S/.test(key.text))).toEqual([]);
    const mac = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform));
    expect(drawn.some((key) => key.text === (mac ? "⇧⌘Z" : "Ctrl + Shift + Z"))).toBe(true);
    expect(drawn.some((key) => key.text === (mac ? "Ctrl + Y" : "⇧⌘Z"))).toBe(false);
    expect(await sheet.locator("h3", { hasText: "With the mouse" }).count()).toBe(1);
    expect(await sheet.locator("dt", { hasText: "+ between two column headings" }).count()).toBe(1);
    // What the marks of a card mean, each drawn as the card draws it.
    expect(await sheet.locator("h3", { hasText: "On a card" }).count()).toBe(1);
    const marks = sheet.locator(".mark-list");
    // Who added a card is said by its tooltip, not by a mark (S324).
    expect(await marks.locator("dt svg").count()).toBe(5);
    expect(await marks.locator("dd", { hasText: "Added by" }).count()).toBe(0);
    expect(await marks.locator("dd", { hasText: "Has a detail" }).count()).toBe(1);
    expect(await marks.locator("dd", { hasText: "Changed by Claude since your last visit" }).count()).toBe(1);
    // It opens at its top, whatever the window leaves of it (T283): its last button is not where the reader starts.
    const scrolled = () => sheet.evaluate((el) => el.scrollTop);
    expect(await scrolled()).toBe(0);
    // It is named by its title, and its way out is beside the title, the first thing Tab finds (T306).
    expect(await sheet.getAttribute("aria-labelledby")).toBe(await sheet.locator("h2").getAttribute("id"));
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toBe("Close");
    expect(await scrolled()).toBe(0);
    // Wide, the sheet is in three columns (T318); narrow, each key stands over what it does (T303).
    const size = page.viewportSize() ?? { width: 1280, height: 800 };
    const columns = () => sheet.locator(".key-sections").evaluate((el) => getComputedStyle(el).columnCount);
    const beside = () =>
      sheet
        .locator(".key-list")
        .first()
        .evaluate((el) => {
          const [dt, dd] = [el.querySelector("dt"), el.querySelector("dd")];
          return (dt?.getBoundingClientRect().top ?? 0) === (dd?.getBoundingClientRect().top ?? 1);
        });
    try {
      await page.setViewportSize({ width: 1099, height: 900 });
      expect(await columns()).toBe("auto");
      const tall = await sheet.evaluate((el) => el.scrollHeight);
      await page.setViewportSize({ width: 1440, height: 900 });
      expect(await columns()).toBe("3");
      // Three columns over the width one had: the sheet is wide, and far less tall (T318).
      expect(await sheet.evaluate((el) => el.clientWidth)).toBeGreaterThan(1000);
      expect(await sheet.evaluate((el) => el.scrollHeight)).toBeLessThan(tall * 0.7);
      // A long section runs on into the next column, but a heading never stands alone at a column's foot:
      // its first key is beside it, in its column.
      const alone = await sheet.locator(".key-section h3").evaluateAll((all) =>
        all.flatMap((heading) => {
          const first = heading.nextElementSibling?.querySelector("dt");
          const [h, k] = [heading.getBoundingClientRect(), first?.getBoundingClientRect()];
          return k && Math.abs(h.left - k.left) < 2 && k.top > h.top ? [] : [heading.textContent];
        }),
      );
      expect(alone).toEqual([]);
      // Their headings stand whole under the title, not half hidden by it (T355).
      const tops = await sheet
        .locator(".key-section h3")
        .evaluateAll((all) => all.map((heading) => Math.round(heading.getBoundingClientRect().top)));
      const under = await sheet.locator(".keys-head").evaluate((el) => el.getBoundingClientRect().bottom);
      expect(Math.min(...tops)).toBeGreaterThanOrEqual(Math.floor(under));
      await page.setViewportSize({ width: 560, height: 800 });
      expect(await columns()).toBe("auto");
      expect(await beside()).toBe(false);
    } finally {
      await page.setViewportSize(size);
    }
    expect(await beside()).toBe(true);
    await shot("44-keys-kanban");
    await sheet.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    // Scrolled, the title stays whole at the top of the sheet, just inside its border (T355).
    expect(
      await sheet.evaluate((el) => {
        const head = el.querySelector(".keys-head")?.getBoundingClientRect().top ?? 0;
        return Math.round(head - el.getBoundingClientRect().top - el.clientTop);
      }),
    ).toBe(0);
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "hidden" });
    // `?` again closes it, as it opened it (T278), and the card has the keyboard back.
    await page.keyboard.press("?");
    await sheet.waitFor({ state: "visible" });
    expect(await scrolled()).toBe(0);
    await page.keyboard.press("?");
    await sheet.waitFor({ state: "hidden" });
    expect(await page.evaluate(() => document.activeElement?.getAttribute("data-id"))).toBe(there);
    // A click beside it closes it too; a click in it does not.
    await page.keyboard.press("?");
    await sheet.waitFor({ state: "visible" });
    await sheet.locator("h2").click();
    expect(await sheet.isVisible()).toBe(true);
    await page.mouse.click(6, 6);
    await sheet.waitFor({ state: "hidden" });
    expect(await page.locator(".palette .keys-open").textContent()).toBe("Keys and gestures (?)");
  });

  test("an empty lane offers to remove it; Undo in the notice puts it back", async () => {
    const ready = await heading("Prêt");
    await page.mouse.move(ready.x + 20, ready.y + 120);
    const cross = page.locator('.sideco-board .add-here[data-type="remove-lane"]');
    await cross.waitFor();
    expect(await cross.getAttribute("aria-label")).toBe("Remove the column Prêt");
    // A lane with cards offers no such thing.
    const doing = await heading("Doing");
    await page.mouse.move(doing.x + 20, doing.y + 160);
    await page.locator('.sideco-board .add-here[data-type="task"]').waitFor();
    expect(await cross.count()).toBe(0);
    await page.mouse.move(ready.x + 20, ready.y + 120);
    await Bun.sleep(200);
    await shot("41-remove-lane");
    await cross.click();
    await until("the lane is gone", async () => !(await lanes()).includes("lane-1"));
    await page.locator(".toast", { hasText: "Column Prêt removed." }).getByRole("button").click();
    await until("the lane is back", async () => (await lanes()).join() === "todo,lane-1,doing,done");
  });

  test("a lane dragged by its heading lands where it is dropped, its cards with it", async () => {
    // Prêt, put back just before, is in the journal before it is on the page: measured sooner,
    // Doing is still where it stood without Prêt, and the drag starts from nothing (T597).
    await page.locator(".layer-heads .lane-label", { hasText: /^Prêt$/ }).waitFor();
    const doing = await heading("Doing");
    const todo = await heading("To do");
    await page.mouse.move(doing.x + 60, doing.y + doing.height / 2);
    await page.mouse.down();
    await page.mouse.move(todo.x - 10, doing.y + doing.height / 2, { steps: 12 });
    await page.locator(".drop-hint.is-lane-drop").waitFor();
    await shot("42-move-lane");
    await page.mouse.up();
    await until("Doing is first", async () => (await lanes()).join() === "doing,todo,lane-1,done");
    expect((await elementOf(BOARD, there))?.lane).toBe("doing");
    // A double click on the name still renames it: the drag takes the heading only once it moves.
    await page.locator(".layer-heads .lane-label", { hasText: /^Doing$/ }).dblclick();
    await typeInEditor("En cours");
    await page.locator(".layer-heads .lane-label", { hasText: /^En cours$/ }).waitFor();
  });

  test("a lane heading takes the keyboard: Shift moves it, + adds one beside it, Delete removes it", async () => {
    // A board of its own, so that the test runs alone as in the suite (T381): En cours, To do, Prêt, Done.
    const KEYS = "colonnes-clavier";
    const made = await agent(
      [
        `board new "Colonnes au clavier" --format kanban --id ${KEYS}`,
        'lane doing "En cours"',
        "lane move doing --before todo",
        'lane add "Prêt" --before done',
        'add task "Là" --lane doing',
      ].join("\n"),
    );
    // `lane add` mints its lane before the task: the card is the last id.
    const held = made.at(-1) ?? "";
    const lanes = async (): Promise<string[]> =>
      ((await workspace()).boards.find((b) => b.id === KEYS)?.laneOrder as string[] | undefined) ?? [];
    await page.locator(".board-picker select").selectOption(KEYS);
    await card(held).waitFor();
    const label = (name: string) =>
      page.locator(".layer-heads .lane-label", { hasText: new RegExp(`^${name}$`) });
    const focused = () => page.evaluate(() => document.activeElement?.textContent ?? null);
    await until(
      "the lanes are En cours, To do, Prêt, Done",
      async () => (await lanes()).join() === "doing,todo,lane-1,done",
    );
    await label("To do").focus();
    expect(await label("To do").getAttribute("aria-label")).toBe("Column To do, 0 cards");
    await page.keyboard.press("Shift+ArrowLeft");
    await until("To do is first", async () => (await lanes())[0] === "todo");
    await until("the keyboard is still on To do", async () => (await focused()) === "To do");
    await page.locator(".spoken", { hasText: "Column To do moved: 1 of 4." }).waitFor({ state: "attached" });

    await page.keyboard.press("+");
    await typeInEditor("Revue");
    await until(
      "Revue is after To do",
      async () => (await lanes()).join() === "todo,lane-2,doing,lane-1,done",
    );
    await until("the keyboard is on Revue", async () => (await focused()) === "Revue");

    await page.keyboard.press("Delete");
    await until("Revue is gone", async () => !(await lanes()).includes("lane-2"));
    // The page redraws its headings once it hears of it: a heading focused before would be replaced.
    await label("Revue").waitFor({ state: "detached" });
    await label("En cours").focus();
    await until("the keyboard is on En cours", async () => (await focused()) === "En cours");
    await page.keyboard.press("Delete");
    await page.locator(".toast", { hasText: "Column En cours still has cards" }).waitFor();
    await page.keyboard.press("ArrowDown");
    expect(await page.evaluate(() => document.activeElement?.getAttribute("data-id"))).toBe(held);
    await agent(`board rm ${KEYS}`);
    await leftBoard(KEYS);
  });
});

describe("a card reordered in its cell, by the mouse", () => {
  const BOARD = "pile";
  const stack = async (): Promise<string> =>
    ((await workspace()).boards.find((b) => b.id === BOARD)?.elements ?? []).map((e) => e.id).join();

  let [one, two, three] = ["", "", ""];

  test("dropped on the upper half of a card, it lands before it; on its own place, nothing is sent", async () => {
    [one, two, three] = await agent(
      `board new "Pile" --id ${BOARD}\nadd event "Un" --col 1\nadd event "Deux" --col 1\nadd event "Trois" --col 1`,
    );
    await page.locator(".board-picker select").selectOption(BOARD);
    await card(three).waitFor();
    const seq = (await workspace()).seq;
    const at = await centre(three);
    await dragTo(three, at.x, at.y + 3);
    await Bun.sleep(300);
    expect((await workspace()).seq).toBe(seq);
    const first = await settled(one);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(first.x + first.width / 2, first.y + 4, { steps: 12 });
    await page.locator(".drop-line").waitFor();
    await shot("43-reorder-in-cell");
    await page.mouse.up();
    await until("Trois is first in its cell", async () => (await stack()) === [three, one, two].join());
    expect((await elementOf(BOARD, three))?.col).toBe(1);
    // The ear hears where it now sits: its step, its row, its rank in the cell.
    await until("Trois is heard first in its cell", async () =>
      ((await card(three).getAttribute("aria-label")) ?? "").includes("column 1, row Event, 1 of 3"),
    );
  });

  test("a step dragged by its number takes the number of the step it is dropped on, its cards with it", async () => {
    await agent("insert-col 1", BOARD);
    // The page has the empty step too: three numbers, the spare one included.
    await page.locator(".band-step-label", { hasText: /^3$/ }).waitFor();
    const second = await page.locator(".band-step-label", { hasText: /^2$/ }).boundingBox();
    const first = await page.locator(".band-step-label", { hasText: /^1$/ }).boundingBox();
    if (!first || !second) throw new Error("no step numbers");
    await page.mouse.move(second.x + second.width / 2, second.y + second.height / 2);
    await page.mouse.down();
    await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2, { steps: 12 });
    await page.locator(".drop-hint.is-lane-drop").waitFor();
    await shot("46-move-step");
    await page.mouse.up();
    await until("the cards are in step 1", async () => (await elementOf(BOARD, one))?.col === 1);
    expect((await elementOf(BOARD, two))?.col).toBe(1);
    await agent(`board rm ${BOARD}`);
    await leftBoard(BOARD);
  });
});

describe("a story map's step taken by its heading", () => {
  test('anywhere along the heading but its edges, with no "+" in the way', async () => {
    const [, pay, story] = await agent(
      'board new "Poignée" --format story-map --id poignee\nadd activity "Chercher" --col 1\nadd activity "Payer" --col 2\nadd story "Par titre" --col 1',
    );
    await page.locator(".board-picker select").selectOption("poignee");
    await card(story).waitFor();
    const two = await page.locator(".band-step-label", { hasText: /^2$/ }).boundingBox();
    const one = await page.locator(".band-step-label", { hasText: /^1$/ }).boundingBox();
    if (!one || !two) throw new Error("no step numbers");
    // Hovered in its middle, a heading offers nothing to add: it is a handle.
    await page.mouse.move(two.x + two.width / 2, two.y + two.height / 2);
    await page.mouse.move(two.x + two.width / 2 + 2, two.y + two.height / 2);
    expect(await page.locator(".add-here").count()).toBe(0);
    // Taken off its number, 30 of its 176 units from its left edge, where an insertion used to be offered, it still moves.
    const column = two.x - one.x;
    await page.mouse.move(two.x + two.width / 2 - (column * 58) / 176, two.y + two.height / 2);
    expect(await page.locator(".add-here").count()).toBe(0);
    await page.mouse.down();
    await page.mouse.move(one.x + one.width / 2, one.y + one.height / 2, { steps: 12 });
    await page.locator(".drop-hint.is-lane-drop").waitFor();
    expect(await page.locator("svg.sideco-board").getAttribute("class")).toContain("is-grabbing");
    await page.mouse.up();
    await until("Payer is in step 1", async () => (await elementOf("poignee", pay))?.col === 1);
    await agent("board rm poignee");
    await leftBoard("poignee");
  });
});

describe("a story map scrolled down", () => {
  test("keeps each step's activity and task in sight under its number: the activity once, with its tally and its chevron (T633, S499, T680)", async () => {
    const stories = Array.from({ length: 14 }, (_, i) => `add story "Story ${i + 1}" --col 1`).join("\n");
    await agent(
      `board new "Carte" --format story-map --id carte-longue\nadd activity "Trouver un livre" --col 1\nadd step "Chercher par titre" --col 1\nadd step "Parcourir" --col 2\nadd step "Loin" --col 8\n${stories}`,
    );
    await page.locator(".board-picker select").selectOption("carte-longue");
    await page.locator("g.card", { hasText: "Story 14" }).waitFor();
    // The activity runs over its steps: its head says its name once, over both.
    const head = page.locator(".heads-steps .heads-activity-label", { hasText: "Trouver un livre" });
    expect(await head.count()).toBe(1);
    // At rest the activity is on the board itself: the head would only say it twice.
    expect(await head.isVisible()).toBe(false);
    await page.locator(".canvas-scroll").evaluate((el) => {
      el.scrollTop = 600;
    });
    await head.waitFor({ state: "visible" });
    // Its step under it, in the steps' own words; its tally beside its name.
    await page.locator(".heads-steps .step-caption", { hasText: "Chercher par titre" }).waitFor();
    expect(await page.locator(".heads-steps .step-caption", { hasText: "Trouver un livre" }).count()).toBe(0);
    expect(await page.locator(".heads-steps .heads-activity-tally").first().textContent()).toMatch(
      /^\d+ done \/ \d+$/,
    );
    // The blue edge of cards Claude just wrote (is-fresh, 2.4 s) is over before the pictures are taken.
    await until(
      "Claude's mark on the new stories gone",
      async () => (await page.locator("g.card.is-fresh").count()) === 0,
    );
    await shot("49-story-map-backbone");
    await page.emulateMedia({ colorScheme: "dark" });
    try {
      await shot("49-story-map-backbone-dark");
      // Its tally reads on the span's tint over the strip: a contrast of 4.5 at least, at 11 px at least.
      const read = await page
        .locator(".heads-steps .heads-activity")
        .first()
        .evaluate((head) => {
          const rgb = (css: string) => (css.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
          const tally = head.querySelector(".heads-activity-tally");
          const span = head.querySelector(".heads-activity-span");
          const strip = document.querySelector(".heads-backbone-strip");
          if (!tally || !span || !strip) return { contrast: 0, size: 0 };
          const tint = Number(getComputedStyle(span).fillOpacity);
          const ground = rgb(getComputedStyle(strip).fill);
          const mixed = rgb(getComputedStyle(span).fill).map(
            (c, i) => c * tint + (ground[i] ?? 0) * (1 - tint),
          );
          const lum = ([r, g, b]: number[]) =>
            [r, g, b]
              .map((c) => (c ?? 0) / 255)
              .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
              .reduce((sum, v, i) => sum + v * ([0.2126, 0.7152, 0.0722][i] ?? 0), 0);
          const [a, b] = [lum(rgb(getComputedStyle(tally).fill)), lum(mixed)];
          return {
            contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
            size: Number.parseFloat(getComputedStyle(tally).fontSize),
          };
        });
      expect(read.contrast).toBeGreaterThanOrEqual(4.5);
      expect(read.size).toBeGreaterThanOrEqual(11);
    } finally {
      await page.emulateMedia({ colorScheme: "light" });
    }
    // Scrolled sideways, its name follows, clear of the corner, while its steps are still in sight.
    await page.locator(".canvas-scroll").evaluate((el) => {
      el.scrollLeft = 500;
    });
    const corner = await page.locator(".heads-corner rect").boundingBox();
    await until("the activity's name clear of the corner", async () => {
      const name = await head.boundingBox();
      return name !== null && corner !== null && name.x >= corner.x + corner.width;
    });
    // Its chevron, there at its right end, folds the activity as the band's does; the keyboard keeps to the band's own.
    const fold = page.locator(".heads-steps .heads-activity-fold");
    expect(await fold.getAttribute("tabindex")).toBe("-1");
    await fold.click();
    await page.locator(".band-activity.is-folded").waitFor();
    await page.locator(".band-activity.is-folded rect.lane-bg").click();
    await page.locator(".band-activity.is-folded").waitFor({ state: "detached" });
    await agent("board rm carte-longue");
    await leftBoard("carte-longue");
  });
});

describe("a story map cut into lanes", () => {
  test("draws each lane as a band of stories, its name in the frozen margin; a story moves between them (S376, T404)", async () => {
    const [, , search] = await agent(
      `board new "Lots" --format story-map --id lots\nadd activity "Acheter" --col 1\nadd task "Chercher" --col 1\nadd story "Recherche simple" --col 1\nlane add "Lot 1"\nlane add "Plus tard"`,
    );
    await page.locator(".board-picker select").selectOption("lots");
    await card(search).waitFor();
    await page.locator(".heads-rows .slice-label", { hasText: "Lot 1" }).waitFor();
    await page.locator(".heads-rows .slice-label", { hasText: /To sort|À trier/ }).waitFor();
    const later = page.locator(".heads-rows .slice-label", { hasText: "Plus tard" });
    const name = await later.boundingBox();
    const story = await card(search).boundingBox();
    if (!story || !name) throw new Error("no story or no lane name");
    // Of no lane, the story is in To sort, under the others.
    expect(story.y).toBeGreaterThan(name.y);
    await agent(`move ${search} --lane lane-1`, "lots");
    await until("the story goes up to its lane", async () => {
      const moved = await card(search).boundingBox();
      const under = await later.boundingBox();
      return !!moved && !!under && moved.y + moved.height < under.y;
    });
    await shot("50-story-map-slices");
    await agent("board rm lots");
    // Whatever boards the tests before left: alone, this one leaves none, and no picker.
    await until("the page has left the board removed", async () => {
      return !(await page.evaluate(() => location.hash)).startsWith("#/b/lots");
    });
  });

  test("a version's name, or a plan's axis words, in focus keep their frame apart from their words, and none when clicked (T707)", async () => {
    await agent(
      `board new "Cadre" --format story-map --id cadre-t707\nadd activity "Acheter" --col 1\nlane add "Lot 1"`,
    );
    await page.locator(".board-picker select").selectOption("cadre-t707");
    const name = page.locator(".heads-rows .slice-label", { hasText: "Lot 1" });
    await name.waitFor();
    try {
      // As the keyboard reaches it: a key pressed, then the focus on the name.
      await page.keyboard.press("Shift");
      await name.evaluate((el: SVGTextElement) => el.focus());
      const frame = await name.evaluate((el) => {
        const style = getComputedStyle(el);
        return { on: el.matches(":focus-visible"), offset: style.outlineOffset, width: style.outlineWidth };
      });
      expect(frame).toEqual({ on: true, offset: "3px", width: "2px" });
      await shot("707-version-name-focus");
      // Clicked, it has the focus but no ring: the browser's own, 5px thick and flush, hid the name (N889).
      const sort = page.locator(".heads-rows .slice-label", { hasText: /To sort|À trier/ });
      await sort.click();
      const clicked = await sort.evaluate((el) => ({
        focused: el.matches(":focus"),
        ring: getComputedStyle(el).outlineStyle,
      }));
      expect(clicked).toEqual({ focused: true, ring: "none" });
      await shot("707-version-name-clicked");
      // A plan's axis words, the same: no ring clicked, the keyboard's apart.
      await agent('board new "Axes" --format impact-effort --id axes-t707\nadd item "Un" --lane quick');
      await page.locator(".board-picker select").selectOption("axes-t707");
      const axis = page.locator('.band-axis .axis-label[data-axis="y"]');
      await axis.waitFor();
      await axis.click();
      expect(await axis.evaluate((el) => [el.matches(":focus"), getComputedStyle(el).outlineStyle])).toEqual([
        true,
        "none",
      ]);
      await page.keyboard.press("Shift");
      await axis.evaluate((el: SVGTextElement) => el.focus());
      expect(await axis.evaluate((el) => getComputedStyle(el).outlineOffset)).toBe("3px");
      await page.locator(".board-picker select").selectOption("cadre-t707");
      await name.waitFor();
      await page.emulateMedia({ colorScheme: "dark" });
      try {
        await page.keyboard.press("Shift");
        await name.evaluate((el: SVGTextElement) => el.focus());
        expect(await name.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
        await shot("707-version-name-focus-dark");
      } finally {
        await page.emulateMedia({ colorScheme: "light" });
      }
    } finally {
      await agent("board rm axes-t707").catch(() => undefined);
      await agent("board rm cadre-t707");
      await leftBoard("cadre-t707");
    }
  });

  test("scrolled down, its lanes' names pass under the columns' heading and the corner, never over them (T633)", async () => {
    const stories = (lane: string) =>
      Array.from({ length: 12 }, (_, i) => `add story "${lane} ${i}" --col 1 --lane ${lane}`).join("\n");
    await agent(
      `board new "Défile" --format story-map --id defile-t633\nadd activity "Acheter" --col 1\nadd task "Chercher" --col 1\nadd task "Loin, pour défiler de côté" --col 12\nlane add "Lot un, un nom long qui court sur les colonnes du tableau"\nlane add "Lot deux"\n${stories("lane-1")}\n${stories("lane-2")}`,
    );
    try {
      await page.goto(`${running.url}/#/b/defile-t633`);
      const heading = page.locator(".heads-steps text").first();
      await heading.waitFor();
      const lane = page.locator(".slice-label", { hasText: "Lot un" });
      await lane.waitFor();
      const at = await heading.boundingBox();
      const named = await lane.boundingBox();
      if (!at || !named) throw new Error("no heading or no lane name");
      // The first lane's name scrolled to the height of the columns' heading, which it crosses.
      await page.locator(".canvas-scroll").evaluate((c, by) => c.scrollBy(0, by), named.y - at.y);
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      const now = await heading.boundingBox();
      const name = await lane.boundingBox();
      if (!now || !name) throw new Error("no heading or no lane name");
      expect(Math.abs(name.y - now.y)).toBeLessThan(now.height);
      expect(name.x + name.width).toBeGreaterThan(now.x + now.width / 2);
      // Painted after it, a name would be over it: the heading, and the corner left of it, come after every lane's name and ground.
      const over = await page.evaluate(() => {
        const layer = document.querySelector(".layer-heads");
        const all = [...(layer?.querySelectorAll("*") ?? [])];
        const last = (sel: string) => Math.max(...all.map((e, i) => (e.matches(sel) ? i : -1)));
        const first = (sel: string) => Math.min(...all.map((e, i) => (e.matches(sel) ? i : all.length)));
        return {
          steps: first(".heads-steps"),
          rows: first(".heads-rows:not(.heads-lanes)"),
          corner: first(".heads-corner"),
          names: last(".slice-label, .slice-head, .slice-tally"),
        };
      });
      expect(over.names).toBeGreaterThan(-1);
      expect(over.steps).toBeGreaterThan(over.names);
      // The rows' names stay over the step numbers, and the corner over both.
      expect(over.rows).toBeGreaterThan(over.steps);
      expect(over.corner).toBeGreaterThan(over.rows);
      // The keyboard lands on a name under the heading, as a lane moved by its keys does: the board scrolls it clear.
      await lane.evaluate((l) => (l as SVGElement).focus({ preventScroll: true }));
      await until("the name focused comes out from under the heading", async () => {
        const strip = page.locator(".heads-steps .heads-strip").first();
        const [h, n] = [await strip.boundingBox(), await lane.boundingBox()];
        return !!h && !!n && n.y >= h.y + h.height;
      });
      // The corner follows the scroll, sideways too, and keeps over the margin.
      await page.locator(".canvas-scroll").evaluate((c) => c.scrollBy(80, 0));
      await until("the corner follows a sideways scroll", async () => {
        const moved = await page.locator(".heads-corner").getAttribute("transform");
        return /translate\((?!0 )[\d.]+ [\d.]+\)/.test(moved ?? "");
      });
    } finally {
      await agent("board rm defile-t633");
    }
  });

  test("its lanes are named, added, moved and removed from the margin, and a story is carried into another (T363)", async () => {
    const BOARD = "couloirs-t363";
    const [, one, two] = await agent(
      `board new "Couloirs" --format story-map --id ${BOARD}\nadd activity "Acheter" --col 1\nadd story "Un" --col 1\nadd story "Deux" --col 1`,
    );
    await page.locator(".board-picker select").selectOption(BOARD);
    await card(two).waitFor();
    const mapped = async () => (await workspace()).boards.find((b) => b.id === BOARD);
    // By their names: an id is never given twice, the lane undone kept its own.
    const lanes = async () => {
      const board = await mapped();
      return (board?.laneOrder ?? []).map((id) => board?.lanes[id] ?? id).join();
    };
    const idOf = async (label: string) => {
      const board = await mapped();
      return (board?.laneOrder ?? []).find((id) => (board?.lanes[id] ?? id) === label);
    };
    const laneOfOne = async () => (await mapped())?.elements.find((e) => e.id === one)?.lane;
    const name = (text: string | RegExp) => page.locator(".heads-rows .slice-label", { hasText: text });
    const editor = page.locator("textarea.card-editor");
    const write = async (words: string) => {
      await editor.fill(words);
      await editor.press("Enter");
    };
    // A map of one lane: its stories' row offers the second from the margin. One Undo takes it back, and no story moves.
    const before = await settled(one);
    const frame = await page.locator("svg.sideco-board").boundingBox();
    if (!frame) throw new Error("no board");
    await page.mouse.move(frame.x + 40, before.y + before.height / 2);
    await page.locator('g.add-here[data-type="lane"]').click();
    await write("Lot 1");
    await name(/To sort/).waitFor();
    await page.locator("button", { hasText: "Undo" }).first().click();
    await name(/To sort/).waitFor({ state: "detached" });
    // The page moves the story back after it takes the name away: until it is back, not at once (T597).
    await until("the story is back where it was", async () => {
      const now = await settled(one);
      return now.x === before.x && now.y === before.y;
    });
    await agent('lane add "Lot 1"', BOARD);
    // A lane's name is a stop of the keyboard, said as a kanban's; To sort is named as any other.
    await name(/To sort/).focus();
    expect(await name(/To sort/).getAttribute("aria-label")).toBe("Lane To sort, 2 stories");
    await page.keyboard.press("Enter");
    await write("Plus tard");
    await name("Plus tard").waitFor();
    // + on a name adds a lane under it.
    await name("Lot 1").focus();
    await page.keyboard.press("+");
    await write("Lot 2");
    await until("a lane under Lot 1", async () => (await lanes()) === "Lot 1,Lot 2,Plus tard");
    // ↓ goes to the name of the lane under it, ↑ back.
    await name("Lot 1").focus();
    await page.keyboard.press("ArrowDown");
    await until("Lot 2 has the keyboard", () => name("Lot 2").evaluate((n) => n === document.activeElement));
    await page.keyboard.press("ArrowUp");
    await until("Lot 1 has the keyboard", () => name("Lot 1").evaluate((n) => n === document.activeElement));
    // A story carried into another band takes its lane.
    // Where Lot 1 stays once the page has drawn Lot 2 under it, not where it was a frame before (T597).
    const lot = await steady(name("Lot 1"), "lane Lot 1");
    await dragTo(one, (await centre(one)).x, lot.y + lot.height / 2);
    await until("the story is in Lot 1", async () => (await laneOfOne()) === (await idOf("Lot 1")));
    // The page has it there before a key moves it on: the keys read the board as drawn, and a card says its lane.
    const said = (lane: string) => async () =>
      (await card(one).getAttribute("aria-label"))?.includes(`lane ${lane}`) ?? false;
    await until("the page has the story in Lot 1", said("Lot 1"));
    // Shift and ↓ past the foot of its band: into the lane under it.
    await card(one).focus();
    await page.keyboard.press("Shift+ArrowDown");
    await until("the story is in Lot 2", async () => (await laneOfOne()) === (await idOf("Lot 2")));
    // Moved, the card takes the keyboard back once the move is saved: only then does the name take it.
    await until(
      "the page has the story in Lot 2, the keyboard on it",
      async () => (await said("Lot 2")()) && (await card(one).evaluate((g) => g === document.activeElement)),
    );
    // Shift and ↓ on the name of a lane moves it under the next.
    await name("Lot 1").focus();
    await page.keyboard.press("Shift+ArrowDown");
    await until("Lot 1 under Lot 2", async () => (await lanes()) === "Lot 2,Lot 1,Plus tard");
    // Delete on the name of a lane left empty removes it, once the page has it empty.
    await until(
      "Lot 1 is said empty",
      async () => (await name("Lot 1").getAttribute("aria-label")) === "Lane Lot 1, 0 stories",
    );
    await name("Lot 1").focus();
    await page.keyboard.press("Delete");
    await until("Lot 1 is gone", async () => (await lanes()) === "Lot 2,Plus tard");
    // The pointer goes back out of the way: on the next board, no card is under it.
    await page.mouse.move(0, 0);
    await agent(`board rm ${BOARD}`);
    await leftBoard(BOARD);
  });
});

describe("a run of columns moved in one gesture, in History (T425)", () => {
  test("reads as one line, its first and last columns and where it went", async () => {
    const BOARD = "suite-t425";
    await agent(
      `board new "Suite" --format event-storming --id ${BOARD}\nadd event "Un" --col 1\nadd event "Deux" --col 2\nadd event "Trois" --col 3`,
    );
    await page.locator(".board-picker select").selectOption(BOARD);
    await agent(`move-col 2-3 1 --board ${BOARD}`);
    await openHistory();
    const runs = page.locator(".history-list .moment", { hasText: "Claude moves columns 2 to 3 to 1" });
    await runs.first().waitFor();
    expect(await runs.count()).toBe(1);
    expect(await page.locator(".history-list .moment", { hasText: /moves column \d/ }).count()).toBe(0);
    await page.locator("#tab-session").click();
    await agent(`board rm ${BOARD}`);
    await leftBoard(BOARD);
  });
});

describe("an activity of a story map folded by its reader (T416)", () => {
  test("its button folds it with its steps into one band, C then Z too, and a click on the band opens it", async () => {
    const BOARD = "replis-t416";
    const [first, typed, , second] = await agent(
      `board new "Replis" --format story-map --id ${BOARD}\nadd activity "Chercher" --col 1\nadd step "Taper" --col 1\nadd step "Filtrer" --col 2\nadd activity "Acheter" --col 3\nadd step "Payer" --col 3`,
    );
    await page.locator(".board-picker select").selectOption(BOARD);
    await card(second).waitFor();
    const before = await card(second).boundingBox();
    const fold = (id: string) => page.locator(`.lane-fold[data-fold="${id}"]`);
    const band = (id: string) => page.locator(`.band-activity.is-folded rect.lane-bg[data-fold="${id}"]`);
    // A click of the mouse where the chevron is drawn, after the activity's last column.
    const chevron = await fold(first).boundingBox();
    if (!chevron) throw new Error("no fold button");
    await page.mouse.click(chevron.x + chevron.width / 2, chevron.y + chevron.height / 2);
    await band(first).waitFor();
    await card(typed).waitFor({ state: "detached" });
    // The activity after it closes up to the band.
    const after = await card(second).boundingBox();
    expect(after?.x ?? 0).toBeLessThan((before?.x ?? 0) - 100);
    await shot("t416-activity-folded");
    // A click anywhere on the band opens it.
    await band(first).click();
    await card(typed).waitFor();
    // C then Z on a step folds its activity; again, opens it.
    await card(typed).focus();
    await page.keyboard.press("c");
    await page.keyboard.press("z");
    await band(first).waitFor();
    // The fold is the reader's: the board did not change.
    expect(
      (await workspace()).boards.find((b) => b.id === BOARD)?.elements.find((e) => e.id === typed)?.col,
    ).toBe(1);
    await band(first).click();
    await card(typed).waitFor();
    await agent(`board rm ${BOARD}`);
    await leftBoard(BOARD);
  });
});

describe("the spotlight on links (S325)", () => {
  const conn = (src: string, dst: string) => page.locator(`g.conn[data-src="${src}"][data-dst="${dst}"]`);
  const lit = (l: Locator) => l.evaluate((g) => g.classList.contains("is-lit"));
  const spotlit = () => page.locator("svg.sideco-board.is-spotlit").count();
  /** A point on a link's line, near its end: its name may sit at its middle. */
  const onLink = (src: string, dst: string) =>
    conn(src, dst)
      .locator("path:not(.conn-hit)")
      .evaluate((path: SVGPathElement) => {
        const at = path.getPointAtLength(path.getTotalLength() - 14);
        const point = new DOMPoint(at.x, at.y).matrixTransform(path.getScreenCTM() ?? undefined);
        return { x: point.x, y: point.y };
      });

  test("a link picked, or a card under the pointer, stays sharp while the rest recedes", async () => {
    const [stock, ship, order, lone] = await agent(
      'board new "Phare" --format flow --id phare\nadd decision "En stock ?" --alias d\nadd step "Expédier" --from @d\nadd step "Commander" --from @d\nadd step "Seul"',
    );
    await page.locator(".board-picker select").selectOption("phare");
    await conn(stock, order).waitFor();
    expect(await spotlit()).toBe(0);

    // A link picked stands out, its two cards with it; the rest recedes.
    const at = await onLink(stock, ship);
    await page.mouse.click(at.x, at.y);
    await until("the link picked is lit", async () => lit(conn(stock, ship)));
    // Picked 14 px from the card it leads to: its bar goes to the free side of the line, off every card (T265).
    const bar = await page.locator(".card-tools").boundingBox();
    if (!bar) throw new Error("the link's bar is shown");
    for (const id of [stock, ship, order, lone]) {
      const box = await card(id).boundingBox();
      if (!box) throw new Error(`card ${id} is drawn`);
      const apart =
        bar.x >= box.x + box.width ||
        box.x >= bar.x + bar.width ||
        bar.y >= box.y + box.height ||
        box.y >= bar.y + bar.height;
      expect(apart).toBe(true);
    }
    await page.waitForTimeout(400);
    await shot("64-spotlight-link");
    expect(await spotlit()).toBe(1);
    expect(await lit(conn(stock, order))).toBe(false);
    expect(await lit(card(ship))).toBe(true);
    expect(await lit(card(order))).toBe(false);

    // A card clicked then takes the toolbar from the link (F4).
    await card(order).click();
    await until("the card's toolbar replaces the link's", async () => {
      const label = await page.locator(".card-tools .tools-label").count();
      return label === 0 && !(await page.locator(".card-tools").isHidden());
    });

    // The card under the pointer owns the light; one with no link leaves it where it was.
    await card(ship).hover();
    await until("the card under the pointer is lit", async () => lit(conn(stock, ship)));
    await page.waitForTimeout(400);
    await shot("65-spotlight-card");
    expect(await lit(conn(stock, order))).toBe(false);
    await card(lone).hover();
    await until("the light goes back to the card chosen", async () => lit(conn(stock, order)));

    // Escape lets everything go: nothing is dimmed any more.
    await page.mouse.move(2, 2);
    await page.keyboard.press("Escape");
    await until("the spotlight is out", async () => (await spotlit()) === 0);

    await agent("board rm phare");
    await leftBoard("phare");
  });

  test("a pointer passing over the cards lights nothing; one resting on a card lights its links (T611)", async () => {
    const [one, two, three] = await agent(
      'board new "Passage" --format flow --id passage\nadd step "Un" --alias a\nadd step "Deux" --from @a\nadd step "Trois" --from @a',
    );
    await page.locator(".board-picker select").selectOption("passage");
    await conn(one, three).waitFor();
    await page.mouse.move(2, 2);
    expect(await spotlit()).toBe(0);
    // The pointer sweeps across the three cards and off the board in one go, whatever the machine's speed:
    // the board never recedes, even well past the rest a card needs.
    const receded = await page.locator("svg.sideco-board").evaluate(
      async (svg, ids) => {
        let seen = false;
        // Every class the svg wore, even one lit and put out in the same moment.
        const watch = new MutationObserver((changes) => {
          seen ||=
            svg.classList.contains("is-spotlit") ||
            changes.some((change) => change.oldValue?.split(" ").includes("is-spotlit"));
        });
        watch.observe(svg, { attributes: true, attributeFilter: ["class"], attributeOldValue: true });
        const over = (at: Element) => at.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
        for (const id of ids) {
          const g = svg.querySelector(`g.card[data-id="${id}"]`);
          if (g) over(g.firstElementChild ?? g);
        }
        svg.dispatchEvent(new PointerEvent("pointerleave"));
        await new Promise((done) => setTimeout(done, 600));
        watch.disconnect();
        return seen;
      },
      [one, two, three],
    );
    expect(receded).toBe(false);

    // At rest on a card, its links light up, after a short wait.
    const from = Date.now();
    await card(one).hover();
    await until("the card at rest is lit", async () => lit(conn(one, two)));
    expect(Date.now() - from).toBeGreaterThanOrEqual(250);

    await page.mouse.move(2, 2);
    await until("the spotlight is out", async () => (await spotlit()) === 0);
    await agent("board rm passage");
    await leftBoard("passage");
  });

  test("a link picked is reversed from its bar, and one Undo turns it back (S349)", async () => {
    const [stock, ship] = await agent(
      'board new "Sens" --format flow --id sens\nadd decision "En stock ?" --alias d\nadd step "Expédier" --from @d --edge oui',
    );
    await page.locator(".board-picker select").selectOption("sens");
    await conn(stock, ship).waitFor();
    const at = await onLink(stock, ship);
    await page.mouse.click(at.x, at.y);
    await page.locator(".card-tools button", { hasText: "Reverse" }).click();
    await conn(ship, stock).waitFor();
    expect(await conn(stock, ship).count()).toBe(0);
    // Its name goes with it, and its bar is put away as the link it named is no more.
    expect(await conn(ship, stock).locator("text.conn-label").textContent()).toBe("oui");
    await page.locator(".card-tools").waitFor({ state: "hidden" });
    await shot("65-link-reversed");
    await page.getByRole("button", { name: "Undo" }).click();
    await conn(stock, ship).waitFor();
    expect(await conn(ship, stock).count()).toBe(0);
    await agent("board rm sens");
    await leftBoard("sens");
  });

  test("a link picked loses its direction from its bar, keeps its name, and one Undo gives it back (T332)", async () => {
    const [stock, ship] = await agent(
      'board new "Relation" --format flow --id relation\nadd decision "En stock ?" --alias d\nadd step "Expédier" --from @d --edge oui',
    );
    await page.locator(".board-picker select").selectOption("relation");
    await conn(stock, ship).waitFor();
    const arrow = async () => (await conn(stock, ship).locator("path[marker-end]").count()) > 0;
    expect(await arrow()).toBe(true);
    const at = await onLink(stock, ship);
    await page.mouse.click(at.x, at.y);
    const button = page.locator(".card-tools button", { hasText: "No direction" });
    expect(await button.getAttribute("aria-pressed")).toBe("false");
    await button.click();
    await until("the link is drawn with no arrow", async () => !(await arrow()));
    expect(await conn(stock, ship).locator("text.conn-label").textContent()).toBe("oui");
    await shot("t332-undirected");
    // Picked again, its bar says it with a dash, and the button is pressed.
    await page.mouse.click(at.x, at.y);
    expect(await page.locator(".card-tools .tools-label").textContent()).toBe(`Link ${stock} — ${ship}`);
    expect(await button.getAttribute("aria-pressed")).toBe("true");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Undo" }).click();
    await until("the arrow is back", async () => arrow());
    await agent("board rm relation");
    await leftBoard("relation");
  });

  test("a link picked takes a note from its bar, found again in the Notes tab by its pair (T333)", async () => {
    const [stock, ship] = await agent(
      'board new "Relation notée" --format flow --id relation-notee\nadd decision "En stock ?" --alias d\nadd step "Expédier" --from @d --edge oui',
    );
    await page.locator(".board-picker select").selectOption("relation-notee");
    await conn(stock, ship).waitFor();
    const at = await onLink(stock, ship);
    await page.mouse.click(at.x, at.y);
    const bar = page.locator(".card-tools");
    // No note yet: Note writes one, and there is no Notes to open.
    expect(await bar.locator("button", { hasText: /^Notes/ }).count()).toBe(0);
    await bar.locator("button", { hasText: /^Note$/ }).click();
    await typeInEditor("Et si le stock est partiel ?");
    const thread = page.locator(`.notes .thread[data-on="${stock}>${ship}"]`);
    await thread.waitFor();
    // The discussion says the link by the titles of its two cards.
    expect(await thread.locator(".thread-on").textContent()).toBe(`${stock}>${ship} · En stock ? → Expédier`);
    // Picked again, the bar counts it, and Notes brings it into view.
    await page.mouse.click(at.x, at.y);
    await bar.locator("button", { hasText: "Notes · 1" }).click();
    await thread.waitFor();
    await shot("t333-link-note");
    // The link removed from its bar, its discussion stays, said as a removed card's is (T437); one Undo
    // brings the link back, and the discussion names it again.
    await page.mouse.click(at.x, at.y);
    await bar.locator("button", { hasText: "Remove the link" }).click();
    await until(
      "the discussion says its link removed",
      async () => ((await thread.locator(".thread-on").textContent()) ?? "") === `${stock}>${ship} (removed)`,
    );
    await page.getByRole("button", { name: "Undo" }).click();
    await until("the discussion names its link again", async () =>
      ((await thread.locator(".thread-on").textContent()) ?? "").endsWith("En stock ? → Expédier"),
    );
    await agent("board rm relation-notee");
    await leftBoard("relation-notee");
  });

  test("an end of a link picked is pulled to another card, and one Undo puts it back (S350)", async () => {
    const [stock, ship, warn] = await agent(
      'board new "Bouts" --format flow --id bouts\nadd decision "En stock ?" --alias d\nadd step "Expédier" --from @d --edge oui\nadd step "Prévenir"',
    );
    await page.locator(".board-picker select").selectOption("bouts");
    await conn(stock, ship).waitFor();
    // A board painted again with its links unchanged keeps their nodes: Chrome gives no click to a node
    // taken away between the press and the release, so a link redrawn under the pointer could not be picked.
    await conn(stock, ship).evaluate((g) => g.setAttribute("data-kept", "yes"));
    const first = await onLink(stock, ship);
    await page.mouse.click(first.x, first.y);
    const ends = page.locator("g.link-ends circle.link-handle-dot");
    await until("the two ends of the link picked", async () => (await ends.count()) === 2);
    await page.keyboard.press("Escape");
    // The ends put away say the board was painted again.
    await until("the link let go", async () => (await ends.count()) === 0);
    expect(await conn(stock, ship).getAttribute("data-kept")).toBe("yes");
    /** Picks the link, then pulls one of its ends, the start (0) or the arrow (1), to a place on screen. */
    const pullEnd = async (src: string, dst: string, end: 0 | 1, to: { x: number; y: number }) => {
      // The ends of a link let go are put away at the next frame: counted before, they would be taken for the new ones.
      await until("no link picked", async () => (await ends.count()) === 0);
      const at = await onLink(src, dst);
      await page.mouse.click(at.x, at.y);
      await until("the two ends of the link picked", async () => (await ends.count()) === 2);
      // The ends are drawn anew at each paint: one measured as it is replaced has no place, and is measured again.
      const found: { x: number; y: number; width: number; height: number }[] = [];
      await until("an end to pull", async () => {
        const measured = await ends.nth(end).boundingBox();
        if (measured) found.push(measured);
        return measured !== null;
      });
      const box = found[0];
      if (!box) throw new Error("no end to pull");
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 6 });
      // The wire is laid: what follows is said of a pull under way, not of a press that did nothing.
      await page.locator("g.link-ends g.link-wire path[d]").first().waitFor({ state: "attached" });
    };
    const inside = async (id: string) => {
      const box = await card(id).boundingBox();
      if (!box) throw new Error(`no card ${id}`);
      return { x: box.x + 14, y: box.y + box.height - 10 };
    };
    // No link picked, no end to pull.
    expect(await ends.count()).toBe(0);

    // The arrow goes to another card: the link keeps its start and its name.
    await pullEnd(stock, ship, 1, await inside(warn));
    expect(await card(warn).evaluate((g) => g.classList.contains("is-link-target"))).toBe(true);
    await shot("67-link-end-pulled");
    await page.mouse.up();
    await conn(stock, warn).waitFor();
    expect(await conn(stock, ship).count()).toBe(0);
    expect(await conn(stock, warn).locator("text.conn-label").textContent()).toBe("oui");
    // The link it was is no more: its bar and its ends are put away.
    await page.locator(".card-tools").waitFor({ state: "hidden" });
    expect(await ends.count()).toBe(0);
    await page.getByRole("button", { name: "Undo" }).click();
    await conn(stock, ship).waitFor();
    expect(await conn(stock, warn).count()).toBe(0);

    // The start goes to another card: the link keeps its arrow and its name.
    await pullEnd(stock, ship, 0, await inside(warn));
    await page.mouse.up();
    await conn(warn, ship).waitFor();
    expect(await conn(stock, ship).count()).toBe(0);
    expect(await conn(warn, ship).locator("text.conn-label").textContent()).toBe("oui");

    // One Undo puts the start back too.
    await page.getByRole("button", { name: "Undo" }).click();
    await conn(stock, ship).waitFor();
    expect(await conn(warn, ship).count()).toBe(0);

    // Released on the card at its other end: the link stays, still picked.
    await pullEnd(stock, ship, 1, await inside(stock));
    expect(await card(stock).evaluate((g) => g.classList.contains("is-link-target"))).toBe(false);
    await page.mouse.up();
    await page.waitForTimeout(150);
    expect(await conn(stock, ship).count()).toBe(1);
    expect(await ends.count()).toBe(2);
    await page.keyboard.press("Escape");
    // Released where no card is: the same.
    const far = await inside(warn);
    await pullEnd(stock, ship, 1, { x: far.x, y: far.y + 160 });
    await page.mouse.up();
    await page.waitForTimeout(150);
    expect(await conn(stock, ship).count()).toBe(1);
    expect(await ends.count()).toBe(2);
    await page.keyboard.press("Escape");
    // Where a link already is, the end does not go: the card aimed at is not outlined.
    await agent(`link ${stock} ${warn} --board bouts`);
    await conn(stock, warn).waitFor();
    await pullEnd(stock, ship, 1, await inside(warn));
    expect(await card(warn).evaluate((g) => g.classList.contains("is-link-target"))).toBe(false);
    await page.mouse.up();
    await page.waitForTimeout(150);
    expect(await conn(stock, ship).count()).toBe(1);
    await page.keyboard.press("Escape");

    await agent("board rm bouts");
    await leftBoard("bouts");
  });
});

describe("a link drawn from the handle of the card chosen (S326)", () => {
  const conn = (src: string, dst: string) => page.locator(`g.conn[data-src="${src}"][data-dst="${dst}"]`);
  const handle = () => page.locator("g.link-handle circle.link-handle-dot");
  // The handle is drawn again with its card: between two drawings it has no box, so it is waited for.
  const centre = async (l: Locator) => {
    let box: Awaited<ReturnType<Locator["boundingBox"]>> = null;
    await until("something to point at", async () => {
      await l.waitFor();
      box = await l.boundingBox();
      return box !== null;
    });
    const at = box as { x: number; y: number; width: number; height: number } | null;
    if (!at) throw new Error("nothing to point at");
    return { x: at.x + at.width / 2, y: at.y + at.height / 2 };
  };
  /** Pulls a wire from the handle to somewhere on the card, not its centre: it lands anywhere on it. */
  const pull = async (to: string, release = true) => {
    const from = await centre(handle());
    const box = await card(to).boundingBox();
    if (!box) throw new Error(`no card ${to}`);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(box.x + 12, box.y + box.height - 10, { steps: 6 });
    if (release) await page.mouse.up();
  };

  test("the wire ends on an arrow, and scrolls the board when held near its edge (T267, T268)", async () => {
    const steps = Array.from(
      { length: 9 },
      (_, i) => `add step "Étape ${i + 2}" --from @s${i} --alias s${i + 1}`,
    );
    const [first] = await agent(
      ['board new "Long fil" --format flow --id long-fil', 'add step "Étape 1" --alias s0', ...steps].join(
        "\n",
      ),
    );
    await page.locator(".board-picker select").selectOption("long-fil");
    await card(first).waitFor();
    const scroller = page.locator(".canvas-scroll");
    const top = () => scroller.evaluate((el) => el.scrollTop);
    // Drawn larger than the window, so that some of it is out of sight below.
    let zoomed = 0;
    while (zoomed < 3 && (await scroller.evaluate((el) => el.scrollHeight - el.clientHeight)) < 200) {
      await page.getByRole("button", { name: "Zoom in" }).click();
      zoomed++;
    }
    await card(first).click();
    await handle().waitFor();
    expect(await top()).toBe(0);
    const from = await centre(handle());
    const frame = await scroller.boundingBox();
    if (!frame) throw new Error("the board is shown");
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 60, from.y + 40, { steps: 4 });
    // The arrow points where the wire goes: its tip is the end of the wire.
    const head = page.locator("g.link-wire path.link-wire-head");
    expect(await head.getAttribute("d")).toMatch(/^M[\d.-]+ [\d.-]+L[\d.-]+ [\d.-]+L[\d.-]+ [\d.-]+Z$/);
    expect(await top()).toBe(0);
    // Held near the foot of the board, the board comes up under the wire, with no move of the pointer.
    await page.mouse.move(from.x + 60, frame.y + frame.height - 6, { steps: 4 });
    await until("the board scrolls on its own", async () => (await top()) > 60);
    await shot("66-wire-arrow-scroll");
    await page.keyboard.press("Escape");
    const stopped = await top();
    await page.waitForTimeout(120);
    expect(await top()).toBe(stopped);
    await page.mouse.up();
    for (; zoomed > 0; zoomed--) await page.getByRole("button", { name: "Zoom out" }).click();
    await agent("board rm long-fil");
    await leftBoard("long-fil");
  });

  test("pulled onto another card, it links them; pulled again onto it, it unlinks them", async () => {
    const [, ship, order] = await agent(
      'board new "Poignée" --format flow --id poignee\nadd decision "En stock ?" --alias d\nadd step "Expédier" --from @d\nadd step "Commander"',
    );
    await page.locator(".board-picker select").selectOption("poignee");
    await card(order).waitFor();
    expect(await handle().count()).toBe(0);

    // Only the card chosen wears the handle, on the right edge of its frame.
    await card(ship).click();
    await handle().waitFor();
    const dot = await centre(handle());
    // Its centre sits on the selection's frame, not on the card's own edge.
    const box = await card(ship).locator(".card-ring").boundingBox();
    if (!box) throw new Error("no card");
    // The box takes in the frame's stroke, 2.5 px: its line runs half of it inside.
    expect(Math.abs(dot.x - (box.x + box.width - 1.25))).toBeLessThan(0.5);
    expect(Math.abs(dot.y - (box.y + box.height / 2))).toBeLessThan(1);
    // A finger takes it as easily as a pointer (T266): a target of 24 px at least, that does not scroll the
    // board, hidden from a screen reader, which has L and the Links section of the Detail tab.
    // Read in one go, as drawn now: a repaint may replace the handle between finding it and reading it (T323).
    const hit = await page.waitForFunction(() => {
      const circle = document.querySelector("g.link-handle circle.link-handle-hit");
      const handle = circle?.parentElement;
      return handle
        ? {
            r: Number(circle.getAttribute("r")),
            touch: getComputedStyle(handle).touchAction,
            hidden: handle.getAttribute("aria-hidden"),
          }
        : false;
    });
    expect(await hit.jsonValue()).toEqual({ r: 12, touch: "none", hidden: "true" });

    // While the wire is held, the card under it says what releasing would do.
    await pull(order, false);
    await until("the card under the wire is the target", async () =>
      card(order).evaluate((g) => g.classList.contains("is-link-target")),
    );
    await shot("66-link-handle-pulled");
    await page.mouse.up();
    await conn(ship, order).waitFor({ state: "attached" });
    expect(await page.locator("g.link-wire").count()).toBe(0);
    // The keyboard is on the card the wire left from, not on the whole board (IX14).
    await until("the keyboard on the card", async () =>
      page.evaluate((id) => document.activeElement?.closest("g.card")?.getAttribute("data-id") === id, ship),
    );
    const spoken = page.locator(".spoken");
    await until(
      "the link made is said",
      async () => (await spoken.textContent()) === `Link ${ship} → ${order} made`,
    );

    // Pulled again onto a card it already points at, the wire cuts the link.
    await card(ship).click();
    await pull(order, false);
    await until("the card under the wire is to be cut", async () =>
      card(order).evaluate((g) => g.classList.contains("is-unlink-target")),
    );
    await page.mouse.up();
    await conn(ship, order).waitFor({ state: "detached" });
    await until(
      "the link cut is said",
      async () => (await spoken.textContent()) === `Link ${ship} → ${order} removed`,
    );

    // Released where no card is, the wire goes back to the dot as it fades, and says so: not a bug.
    await card(ship).click();
    const from = await centre(handle());
    const empty = await page.evaluate(({ x, y }) => {
      for (let dy = 60; dy < 600; dy += 20)
        for (const sy of [1, -1]) {
          const at = document.elementFromPoint(x, y + sy * dy);
          if (at?.closest(".sideco-board") && !at.closest("g.card, g.conn")) return { x, y: y + sy * dy };
        }
      throw new Error("no empty spot");
    }, from);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(empty.x, empty.y, { steps: 6 });
    await page.mouse.up();
    await until(
      "a release in the void is said",
      async () => (await spoken.textContent()) === "No card aimed at",
    );
    await page.locator("g.link-wire").waitFor({ state: "detached" });
    expect(await conn(ship, order).count()).toBe(0);

    // Escape lets the wire go: nothing is linked.
    await card(ship).click();
    await pull(order, false);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    expect(await page.locator("g.link-wire").count()).toBe(0);
    expect(await conn(ship, order).count()).toBe(0);

    await agent("board rm poignee");
    await leftBoard("poignee");
  });
});

describe("the links of a card in its Detail tab, for the keyboard (S310)", () => {
  const edgeOf = async (src: string, dst: string) =>
    (await workspace()).boards
      .find((b) => b.id === "liens")
      ?.edges.find((e) => e.src === src && e.dst === dst);
  const rows = () => page.locator(".card-panel-links li");

  test("each link is listed with the card at its other end, and named or removed from there", async () => {
    const [stock, ship, order] = await agent(
      'board new "Liens" --format flow --id liens\nadd decision "En stock ?" --alias d\nadd step "Expédier" --from @d --edge oui\nadd step "Commander" --from @d',
    );
    await page.locator(".board-picker select").selectOption("liens");
    await card(order).waitFor();
    await card(stock).click();
    await page.getByRole("tab", { name: "Detail" }).click();
    await until("the two links in the Detail tab", async () => (await rows().count()) === 2);
    expect(await rows().nth(0).textContent()).toContain(`${ship} Expédier`);
    expect(await rows().nth(0).textContent()).toContain("oui");

    // Named from the keyboard: Name opens a field in the row, Enter keeps the words.
    await rows().nth(1).getByRole("button", { name: "Name" }).focus();
    await page.keyboard.press("Enter");
    const field = page.locator(".card-panel-links input");
    await field.waitFor();
    await page.keyboard.type("en rupture");
    await page.keyboard.press("Enter");
    await until("the link is named", async () => (await edgeOf(stock, order))?.label === "en rupture");
    // The panel repaints with the name: the keyboard stays on Name through it (T444).
    await until(
      "the row says its name",
      async () => (await rows().nth(1).textContent())?.includes("en rupture") === true,
    );
    await until("the keyboard is back on Name", async () =>
      rows()
        .nth(1)
        .getByRole("button", { name: "Name" })
        .evaluate((b) => b === document.activeElement),
    );
    await shot("67-card-panel-links");

    // Escape leaves the name as it was.
    await page.keyboard.press("Enter");
    await field.waitFor();
    await page.keyboard.type("perdu");
    await page.keyboard.press("Escape");
    await field.waitFor({ state: "detached" });
    expect((await edgeOf(stock, order))?.label).toBe("en rupture");

    // Removed from there.
    await rows().nth(0).getByRole("button", { name: "Remove the link" }).click();
    await until("the link is removed", async () => (await edgeOf(stock, ship)) === undefined);
    await until("one link left in the list", async () => (await rows().count()) === 1);

    // Reversed from there (S349): the link goes the other way, its name kept, and the keyboard stays on Reverse.
    expect(await rows().nth(0).textContent()).toContain(`→ ${order}`);
    await rows().nth(0).getByRole("button", { name: "Reverse" }).focus();
    await page.keyboard.press("Enter");
    await until("the link is turned round", async () => (await edgeOf(order, stock))?.label === "en rupture");
    expect(await edgeOf(stock, order)).toBeUndefined();
    await until("the row says the other way", async () =>
      ((await rows().nth(0).textContent()) ?? "").includes(`← ${order}`),
    );
    await until("the keyboard is still on Reverse", async () =>
      rows()
        .nth(0)
        .getByRole("button", { name: "Reverse" })
        .evaluate((b) => b === document.activeElement),
    );
    // One Undo turns it back.
    await page.getByRole("button", { name: "Undo" }).click();
    await until(
      "the link is back as it was",
      async () => (await edgeOf(stock, order))?.label === "en rupture",
    );
    expect(await edgeOf(order, stock)).toBeUndefined();

    await page.keyboard.press("Escape");
    await agent("board rm liens");
    await leftBoard("liens");
  });

  test("the card at the other end of a link is a click away: it is chosen, and the tab reads it (T328)", async () => {
    const [from, to] = await agent(
      'board new "Bouts" --format flow --id bouts\nadd step "Départ" --alias a\nadd step "Arrivée" --from @a',
    );
    await page.locator(".board-picker select").selectOption("bouts");
    await card(to).waitFor();
    await card(from).click();
    await page.getByRole("tab", { name: "Detail" }).click();
    await until("the link in the Detail tab", async () => (await rows().count()) === 1);
    const end = rows()
      .nth(0)
      .getByRole("button", { name: `${to} Arrivée` });
    await end.click();
    await until("the card at the other end chosen", async () =>
      ((await card(to).getAttribute("class")) ?? "").includes("is-selected"),
    );
    expect(await card(from).getAttribute("class")).not.toContain("is-selected");
    // The tab now reads that card: its link leads back to the first.
    await until("the link back listed", async () =>
      ((await rows().nth(0).textContent()) ?? "").includes(`← ${from} Départ`),
    );
    await page.keyboard.press("Escape");
    await agent("board rm bouts");
    await leftBoard("bouts");
  });
  test("Insert a step, in a link's row of a flow, puts a step on it from the keyboard; never on a kanban's, a card on a C4's (T694, T693)", async () => {
    const conn = (src: string, dst: string) => page.locator(`g.conn[data-src="${src}"][data-dst="${dst}"]`);
    const edges = async (id: string) =>
      ((await workspace()).boards.find((b) => b.id === id)?.edges ?? []).map(
        (e) => `${e.src}>${e.dst}:${e.label ?? ""}`,
      );
    const insert = () => rows().nth(0).getByRole("button", { name: "Insert a step" });
    const [stock, ship] = await agent(
      'board new "Étapes" --format flow --id etapes\nadd decision "En stock ?" --alias d\nadd step "Expédier" --from @d --edge oui',
    );
    try {
      await page.locator(".board-picker select").selectOption("etapes");
      await conn(stock, ship).waitFor({ state: "attached" });
      const open = async () => {
        await card(stock).click();
        await page.getByRole("tab", { name: "Detail" }).click();
        await until("the link in the Detail tab", async () => (await rows().count()) === 1);
        // From Name, Tab is the next button of the row.
        await rows().nth(0).getByRole("button", { name: "Name" }).focus();
        await page.keyboard.press("Tab");
        await until("the keyboard on Insert a step", async () =>
          insert().evaluate((b) => b === document.activeElement),
        );
      };
      await open();
      await shot("86-card-panel-insert");
      await page.emulateMedia({ colorScheme: "dark" });
      try {
        await shot("86-card-panel-insert-dark");
      } finally {
        await page.emulateMedia({ colorScheme: "light" });
      }

      // Given up, nothing is sent, and the keyboard is not lost in the page.
      await page.keyboard.press("Enter");
      await page.locator("textarea.card-editor").waitFor();
      await page.keyboard.press("Escape");
      await page.locator("textarea.card-editor").waitFor({ state: "hidden" });
      expect(await edges("etapes")).toEqual([`${stock}>${ship}:oui`]);
      await until("the keyboard back on the card", async () =>
        page.evaluate(
          (id) => document.activeElement?.closest("g.card")?.getAttribute("data-id") === id,
          stock,
        ),
      );

      // Its name written, the step stands on the link; the keyboard is on the new card.
      await open();
      await page.keyboard.press("Enter");
      await page.locator("textarea.card-editor").waitFor();
      await page.keyboard.type("Vérifier");
      await page.keyboard.press("Enter");
      let made = "";
      await until("the link cut through the new step", async () => {
        const now = await edges("etapes");
        made = now.find((e) => e.startsWith(`${stock}>`))?.split(/[>:]/)[1] ?? "";
        return now.length === 2 && made !== ship && now.includes(`${made}>${ship}:`);
      });
      expect(await edges("etapes")).toContain(`${stock}>${made}:oui`);
      await until("the keyboard on the new card", async () =>
        page.evaluate(
          (id) => document.activeElement?.closest("g.card")?.getAttribute("data-id") === id,
          made,
        ),
      );
      // One Undo takes it all back.
      await page.locator(".undo button").first().click();
      await until(
        "the link whole again",
        async () => (await edges("etapes")).join() === `${stock}>${ship}:oui`,
      );

      // The past is read-only: its rows offer none.
      await openHistory();
      await page.locator(".history-list .moment").nth(1).click();
      await page.locator(".banner").waitFor({ state: "visible" });
      await card(stock).click();
      await page.getByRole("tab", { name: "Detail" }).click();
      await until("the link in the Detail tab of the past", async () => (await rows().count()) >= 1);
      expect(
        await page.locator(".card-panel-links").getByRole("button", { name: "Insert a step" }).count(),
      ).toBe(0);
      await page.locator(".banner button").click();
      await page.locator(".banner").waitFor({ state: "hidden" });

      // A story's task is a part, not a link of a flow: its row offers none.
      const [story] = await agent(
        'board new "Parts" --format kanban --id parts-t694\nadd story "Livrer" --lane todo --alias s\nadd task "Emballer" --from @s',
      );
      await page.locator(".board-picker select").selectOption("parts-t694");
      await card(story).waitFor();
      await card(story).click();
      await page.getByRole("tab", { name: "Detail" }).click();
      await until("the task in the Detail tab", async () => (await rows().count()) === 1);
      expect(await rows().nth(0).getByRole("button", { name: "Detach" }).count()).toBe(1);
      expect(await insert().count()).toBe(0);

      // A C4's link offers its own, a card (T693): not the flow's step, kept from the board before.
      const [person, system] = await agent(
        'board new "Contexte" --format c4-context --id contexte-t694\nadd person "Client" --alias p\nadd system "Boutique" --from @p --edge "achète"',
      );
      await page.locator(".board-picker select").selectOption("contexte-t694");
      await conn(person, system).waitFor({ state: "attached" });
      await card(person).click();
      await page.getByRole("tab", { name: "Detail" }).click();
      await until("the link in the Detail tab", async () => (await rows().count()) === 1);
      expect(await rows().nth(0).getByRole("button", { name: "Name" }).count()).toBe(1);
      expect(await insert().count()).toBe(0);
      expect(await rows().nth(0).getByRole("button", { name: "Insert a card" }).count()).toBe(1);
    } finally {
      for (const id of ["etapes", "parts-t694", "contexte-t694"])
        await agent(`board rm ${id}`).catch(() => undefined);
    }
  });
});

describe("a flow's branches named from the page", () => {
  const conn = (src: string, dst: string) => page.locator(`g.conn[data-src="${src}"][data-dst="${dst}"]`);
  const named = (src: string, dst: string) => conn(src, dst).locator("text.conn-label");

  test("a link takes a name from its toolbar or a double click, and an empty name comes off", async () => {
    const [stock, ship, order] = await agent(
      'board new "Branches" --format flow --id branches\nadd decision "En stock ?" --alias d\nadd step "Expédier" --from @d --edge oui\nadd step "Commander" --from @d',
    );
    await page.locator(".board-picker select").selectOption("branches");
    await conn(stock, order).waitFor();

    // A click on the link opens its toolbar; Name opens the editor on its name.
    await named(stock, ship).click();
    await page.locator(".card-tools button", { hasText: "Name" }).click();
    expect(await page.locator("textarea.card-editor").inputValue()).toBe("oui");
    await typeInEditor("en stock");
    await until("the branch is renamed", async () => (await named(stock, ship).textContent()) === "en stock");

    // A double click on a link without a name names it.
    const middle = await conn(stock, order)
      .locator("path")
      .first()
      .evaluate((path: SVGPathElement) => {
        const at = path.getPointAtLength(path.getTotalLength() - 12);
        const point = new DOMPoint(at.x, at.y).matrixTransform(path.getScreenCTM() ?? undefined);
        return { x: point.x, y: point.y };
      });
    // Near its arrow too, where the first click lays the end of the link picked under the second (S350),
    // and by a hand that trembles: two pixels between press and release are not a pull.
    await page.mouse.click(middle.x, middle.y);
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.down({ clickCount: 2 });
    await page.mouse.move(middle.x + 2, middle.y + 1);
    await page.mouse.up({ clickCount: 2 });
    await typeInEditor("en rupture");
    await named(stock, order).waitFor();
    expect(await named(stock, order).textContent()).toBe("en rupture");
    await shot("51-flow-branches-named");

    // Emptied, the name comes off the link.
    await named(stock, ship).dblclick();
    await typeInEditor("");
    await named(stock, ship).waitFor({ state: "detached" });

    await agent("board rm branches");
    await leftBoard("branches");
  });
});

describe("a step put on a link of a flow (S526, T684)", () => {
  const conn = (src: string, dst: string) => page.locator(`g.conn[data-src="${src}"][data-dst="${dst}"]`);
  /** A link drawn: straight up and down it has no width, which a locator would call hidden. */
  const drawn = (src: string, dst: string) => conn(src, dst).waitFor({ state: "attached" });
  const plus = () => page.locator("g.link-insert");
  /** A point on the link, `share` of its length from its source, in the page. */
  const onLink = (src: string, dst: string, share: number) =>
    conn(src, dst)
      .locator("path:not(.conn-hit)")
      .evaluate((path: SVGPathElement, part: number) => {
        const at = path.getPointAtLength(path.getTotalLength() * part);
        const point = new DOMPoint(at.x, at.y).matrixTransform(path.getScreenCTM() ?? undefined);
        return { x: point.x, y: point.y };
      }, share);
  const named = (label: string) => page.locator("g.card", { hasText: label });
  /** The id the companion gave the card of that name, once it has given it. */
  const idOf = async (label: string): Promise<string> => {
    let id = "";
    await until(`${label} has its id`, async () => {
      id = (await named(label).getAttribute("data-id")) ?? "";
      return /^[A-Z]+\d+$/.test(id);
    });
    return id;
  };

  test('its "+" in the middle of the link, or Insert a step in its bar, cuts the link through a new step; one Undo takes it back', async () => {
    const [stock, ship] = await agent(
      'board new "Insérer" --format flow --id inserer\nadd decision "En stock ?" --alias d\nadd step "Expédier" --from @d --edge oui',
    );
    await page.locator(".board-picker select").selectOption("inserer");
    await drawn(stock, ship);

    // The pointer on the link shows a small "+" beside its name, never over it.
    const start = await onLink(stock, ship, 0.2);
    await page.mouse.move(start.x, start.y);
    await plus().waitFor();
    const box = await plus().boundingBox();
    const name = await conn(stock, ship).locator("text.conn-label").boundingBox();
    expect(box && box.width <= 20 && box.height <= 20).toBe(true);
    if (!box || !name) throw new Error("the + or the link's name is not drawn");
    const apart =
      box.x + box.width <= name.x ||
      name.x + name.width <= box.x ||
      box.y + box.height <= name.y ||
      name.y + name.height <= box.y;
    expect(apart).toBe(true);
    await shot("84-link-insert");
    await page.emulateMedia({ colorScheme: "dark" });
    try {
      await shot("84-link-insert-dark");
    } finally {
      await page.emulateMedia({ colorScheme: "light" });
    }

    // Given up, the editor sends nothing: the link is still whole.
    await plus().click();
    await page.locator("textarea.card-editor").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("textarea.card-editor").waitFor({ state: "hidden" });
    expect(await conn(stock, ship).count()).toBe(1);

    // A double click on it puts one step, and does not name the link.
    await page.mouse.move(start.x, start.y);
    await plus().dblclick();
    await page.locator("textarea.card-editor").waitFor();
    expect(await page.locator("textarea.card-editor").inputValue()).toBe("");
    expect(await page.locator("textarea.card-editor").getAttribute("placeholder")).not.toBe("oui");
    await page.keyboard.press("Escape");
    await page.locator("textarea.card-editor").waitFor({ state: "hidden" });
    expect(await conn(stock, ship).locator("text.conn-label").textContent()).toBe("oui");

    // Its name written, the step stands on the link: the source keeps the link's name, the step goes on.
    await page.mouse.move(2, 2);
    await page.mouse.move(start.x, start.y);
    await plus().click();
    await typeInEditor("Vérifier");
    await named("Vérifier").waitFor();
    const check = await idOf("Vérifier");
    await drawn(check, ship);
    expect(await conn(stock, ship).count()).toBe(0);
    expect(await conn(stock, check).locator("text.conn-label").textContent()).toBe("oui");
    // One Undo takes it all back.
    await page.locator(".undo button").first().click();
    await drawn(stock, ship);
    expect(await named("Vérifier").count()).toBe(0);

    // A click elsewhere on the link still picks it; Insert a step, in its bar, does the same.
    await page.mouse.move(2, 2);
    const near = await onLink(stock, ship, 0.85);
    await page.mouse.click(near.x, near.y);
    const insert = page.locator(".card-tools button", { hasText: "Insert a step" });
    await insert.click();
    await typeInEditor("Contrôler");
    await named("Contrôler").waitFor();
    const control = await idOf("Contrôler");
    await drawn(control, ship);
    expect(await conn(stock, control).locator("text.conn-label").textContent()).toBe("oui");

    // The past is read-only: no "+" on its links.
    await openHistory();
    await page.locator(".history-list .moment").nth(1).click();
    await page.locator(".banner").waitFor({ state: "visible" });
    await drawn(stock, control);
    const past = await onLink(stock, control, 0.2);
    await page.mouse.move(past.x, past.y);
    await page.waitForTimeout(300);
    expect(await plus().count()).toBe(0);
    await page.locator(".banner button").click();
    await page.locator(".banner").waitFor({ state: "hidden" });

    await agent("board rm inserer");
    await leftBoard("inserer");
  });

  // One test a workshop: the card put there is of its format's kind, and in a C4 · Containers' system, in its frame.
  for (const [format, script, kind, frame] of [
    [
      "c4-context",
      'add person "Client" --alias a\nadd system "Boutique" --from @a --edge "achète"',
      /^Y\d+$/,
      undefined,
    ],
    [
      "c4-container",
      'add system "Boutique" --alias y\nadd container "Site" --alias a\nadd container "API" --from @a --edge "appelle" --alias b\nattach @a @y\nattach @b @y',
      /^CT\d+$/,
      true,
    ],
    [
      "class-diagram",
      'add class "Commande" --alias a\nadd class "Ligne" --from @a --edge "contient"',
      /^CL\d+$/,
      undefined,
    ],
  ] as const)
    test(`on a ${format}: its "+" puts a card of its kind${frame ? ", in the frame both ends are in" : ""}; the bar says Insert a card (T693)`, async () => {
      const id = `inserer-${format}`;
      const made = await agent(`board new "Insérer" --format ${format} --id ${id}\n${script}`);
      const [src, dst] = format === "c4-container" ? [made[1], made[2]] : [made[0], made[1]];
      if (!src || !dst) throw new Error("no link made");
      await page.locator(".board-picker select").selectOption(id);
      await drawn(src, dst);
      try {
        const at = await onLink(src, dst, 0.2);
        await page.mouse.move(at.x, at.y);
        await plus().click();
        await typeInEditor("Entre");
        await named("Entre").waitFor();
        const between = await idOf("Entre");
        expect(between).toMatch(kind);
        await drawn(between, dst);
        expect(await conn(src, dst).count()).toBe(0);
        const added = (await workspace()).boards
          .find((b) => b.id === id)
          ?.elements.find((e) => e.id === between);
        expect(added?.parent).toBe(frame ? made[0] : undefined);
        // In the bar of a link picked, the same gesture says a card, not a step.
        await page.mouse.move(2, 2);
        const near = await onLink(between, dst, 0.85);
        await page.mouse.click(near.x, near.y);
        await page.locator(".card-tools").waitFor();
        expect(await page.locator(".card-tools button", { hasText: "Insert a card" }).count()).toBe(1);
        expect(await page.locator(".card-tools button", { hasText: "Insert a step" }).count()).toBe(0);
        await page.keyboard.press("Escape");
      } finally {
        await agent(`board rm ${id}`);
        await leftBoard(id);
      }
    });
});

describe("a long flow in a wide window", () => {
  test("folds into columns side by side, and fits the window without scrolling", async () => {
    const steps = Array.from(
      { length: 14 },
      (_, i) => `add step "Étape ${i + 2}" --from @s${i + 1} --alias s${i + 2}`,
    );
    await agent(
      ['board new "Chaîne" --format flow --id chaine', 'add step "Étape 1" --alias s1', ...steps].join("\n"),
    );
    await page.locator(".board-picker select").selectOption("chaine");
    await page.locator("g.card", { hasText: "Étape 15" }).waitFor();
    const lefts = await page
      .locator("g.card")
      .evaluateAll((cards) => [...new Set(cards.map((c) => Math.round(c.getBoundingClientRect().left)))]);
    expect(lefts.length).toBeGreaterThan(1);
    const room = await page.locator(".canvas-scroll").evaluate((el) => ({
      wide: el.scrollWidth <= el.clientWidth,
      tall: el.scrollHeight <= el.clientHeight,
    }));
    expect(room).toEqual({ wide: true, tall: true });
    await shot("52-flow-folded");
    await agent("board rm chaine");
    await leftBoard("chaine");
  });
});

describe("a tab opened on no board in particular", () => {
  const MINE = "tenu";
  const OTHER = "autre-session";

  test("a tab opened on the project, no board named, shows its home, not the latest board (T616)", async () => {
    const [here] = await agent('board new "Ouvert" --format kanban --id ouvert-t616\nadd task "Là"');
    const tab = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    tab.setDefaultTimeout(4000);
    try {
      await tab.goto(running.url);
      await tab.locator(".home .board-tile").first().waitFor();
      expect(await tab.locator("g.card").count()).toBe(0);
      expect(await tab.evaluate(() => location.hash)).not.toContain("/b/");
      // A board Claude makes meanwhile is told, and the home stays.
      await agent('board new "Ouvert ensuite" --format kanban --id ouvert-t616-bis');
      await tab.locator(".toast", { hasText: "Ouvert ensuite" }).waitFor();
      expect(await tab.evaluate(() => location.hash)).not.toContain("/b/");
      expect(await tab.locator(".home").isVisible()).toBe(true);
      // A board named in the address still opens on it.
      await tab.goto(`${running.url}/#/b/ouvert-t616`);
      await tab.locator(`g.card[data-id="${here}"]`).waitFor();
      expect(await tab.locator(".home").isHidden()).toBe(true);
    } finally {
      await tab.close();
      await agent("board rm ouvert-t616\nboard rm ouvert-t616-bis");
    }
  });

  test("keeps the board it shows when another one is created, and Undo acts on it", async () => {
    const [here] = await agent(`board new "Tenu" --format kanban --id ${MINE}\nadd task "Ici"`);
    const context = await browser.newContext();
    const tab = await context.newPage();
    tab.setDefaultTimeout(4000);
    // The board shown is named in the address: it is that tab's own, not whichever came last.
    await tab.goto(`${running.url}/#/b/${MINE}`);
    await tab.locator(`g.card[data-id="${here}"]`).focus();
    await tab.keyboard.press("Shift+ArrowRight");
    await until("the task moved", async () => (await elementOf(MINE, here))?.lane === "doing");
    await agent(`board new "Autre session" --format kanban --id ${OTHER}`);
    await tab.locator(".toast", { hasText: "Autre session" }).waitFor();
    expect(await tab.evaluate(() => location.hash)).toBe(`#/b/${MINE}`);
    await tab.keyboard.press("Control+z");
    await until("the task is back", async () => (await elementOf(MINE, here))?.lane === "todo");
    await agent(`board rm ${OTHER}\nboard rm ${MINE}`);
    await context.close();
  });
});

describe("tidying up", () => {
  const listed = (): Promise<string[]> =>
    page
      .locator(".board-picker option")
      // The first option is every board, the home page (T90).
      .evaluateAll((options) => options.map((o) => (o as HTMLOptionElement).value).filter(Boolean));

  /** Stops the companion and starts it again on the same port, as an update of Sideco does. */
  const restart = async (locale?: Locale): Promise<void> => {
    const port = running.port;
    running.stop();
    running = await start(root, port, { locale });
  };
  /**
   * Chrome logs the stream a restart cut, and where the human writes if the page was saying it then,
   * however it was cut (T449); anything else it logged since `before` stays a problem.
   */
  const forgiveTheCut = (before: number): void => {
    const cut = /net::ERR_(INCOMPLETE_CHUNKED_ENCODING|CONNECTION_REFUSED)|net::ERR_\w+ \(api\/writing\)$/;
    problems.splice(before, problems.length - before, ...problems.slice(before).filter((p) => !cut.test(p)));
  };
  /** A mark only a reload takes away: it lives on the document's `window`. */
  const mark = (): Promise<void> =>
    page.evaluate(() => {
      (window as { sameDocument?: true }).sameDocument = true;
    });
  const marked = (): Promise<boolean> =>
    page.evaluate(() => (window as { sameDocument?: true }).sameDocument === true);
  // The cards of "flux-sideco", as Claude adds them across the restarts.
  let [started, resumed, latest] = ["", "", ""];

  test("a board Claude removes leaves the picker; the page moves to one that exists and says so", async () => {
    const [discard] = await agent(
      'board new "Brouillon" --format retro --id brouillon\nadd point "À jeter" --lane keep',
    );
    await page.locator(".board-picker select").selectOption("brouillon");
    await card(discard).waitFor();

    await agent("board rm brouillon");
    await until("the removed board left the picker", async () => !(await listed()).includes("brouillon"));
    await page.locator(".toast", { hasText: "Claude removed the board “Brouillon”" }).waitFor();
    const remaining = (await workspace()).boards.map((b) => b.id);
    expect(await listed()).toEqual(remaining);
    expect(page.url()).toEndWith(`#/b/${remaining.at(-1)}`);
    expect(await page.locator(".board-picker select").inputValue()).toBe(remaining.at(-1) ?? "");
    expect(await page.locator("g.card").count()).toBeGreaterThan(0);
  });

  test("the human removes a board from the page, after being asked once", async () => {
    const [nothing] = await agent(
      'board new "À jeter" --format kanban --id a-jeter\nadd task "Rien" --lane todo',
    );
    await page.locator(".board-picker select").selectOption("a-jeter");
    await card(nothing).waitFor();

    const remove = page.locator(".board-menu button.remove-board");
    const sheet = page.locator("dialog.remove-board");
    expect(await remove.getAttribute("title")).toBe("Remove the board “À jeter”");
    // Out of the way, one click off: the board menu, beside the board's name.
    await page.locator(".board-menu summary").click();
    expect(await page.locator(".board-menu summary").getAttribute("aria-label")).toBe(
      "Board: new, export, remove",
    );
    await remove.click();
    expect(await sheet.locator("h2").textContent()).toBe("Remove the board “À jeter”?");
    expect(await sheet.locator("p").textContent()).toStartWith("It holds 1 card. ");
    await shot("12-remove-board");
    // The safe answer has the focus: Enter keeps the board.
    await page.keyboard.press("Enter");
    await sheet.waitFor({ state: "hidden" });
    expect(await listed()).toContain("a-jeter");

    await page.locator(".board-menu summary").click();
    await remove.click();
    await sheet.locator("button.danger").click();
    await until("the removed board left the picker", async () => !(await listed()).includes("a-jeter"));
    await sheet.waitFor({ state: "hidden" });
    const remaining = (await workspace()).boards.map((b) => b.id);
    expect(remaining).not.toContain("a-jeter");
    expect(page.url()).toEndWith(`#/b/${remaining.at(-1)}`);
    // The agent is told: the removal is one of the human's changes.
    expect(await pending()).toContain("a-jeter");
  });

  test("a companion restarted on another journal: the page forgets the boards that are gone", async () => {
    expect((await listed()).length).toBeGreaterThan(1);
    const port = running.port;
    const before = problems.length;
    running.stop();
    renameSync(join(dataDir(root), "boards.jsonl"), join(dataDir(root), "boards.jsonl.bak"));
    running = await start(root, port);
    [started] = await agent('board new "Flux Sideco" --id flux-sideco\nadd event "Session démarrée" --col 1');

    for (let attempt = 0; attempt < 200 && (await listed()).join() !== "flux-sideco"; attempt++)
      await Bun.sleep(50);
    expect(await listed()).toEqual(["flux-sideco"]);
    await card(started).waitFor();
    expect(await page.locator("g.card").count()).toBe(1);
    expect(page.url()).toEndWith("#/b/flux-sideco");
    expect(await status().textContent()).not.toContain("disconnected");
    forgiveTheCut(before);
  });

  test("a companion restarted with the same page leaves the open tab as it is", async () => {
    const before = problems.length;
    await mark();
    await restart();
    // Once the tab follows the new run, its presence frame is sent: a card added then comes after it.
    for (let attempt = 0; attempt < 200 && running.hub.watching === 0; attempt++) await Bun.sleep(50);
    [resumed] = await agent('add event "Session reprise" --col 2', "flux-sideco");
    await card(resumed).waitFor();
    expect(await marked()).toBe(true);
    forgiveTheCut(before);
  });

  test("a companion restarted with the same page keeps the card chosen, without a reload", async () => {
    const before = problems.length;
    await card(started).click();
    const chosen = async () => ((await card(started).getAttribute("class")) ?? "").includes("is-selected");
    await until("chosen", chosen);
    await mark();
    await restart();
    for (let attempt = 0; attempt < 200 && running.hub.watching === 0; attempt++) await Bun.sleep(50);
    // The tab replays the journal again: the card comes back chosen once it is done.
    [latest] = await agent('add event "Après le redémarrage" --col 3', "flux-sideco");
    await card(latest).waitFor();
    await until("chosen again after the restart", chosen);
    expect(await marked()).toBe(true);
    await page.keyboard.press("Escape");
    await until("left", async () => !(await chosen()));
    forgiveTheCut(before);
  });

  test("keeps the card chosen when the restart and the whole replay come before the page paints (T444)", async () => {
    const before = problems.length;
    await card(started).click();
    const chosen = async () => ((await card(started).getAttribute("class")) ?? "").includes("is-selected");
    await until("chosen", chosen);
    // No frame is drawn while the companion restarts and the tab replays its journal, as on a busy runner.
    await holdFrames();
    await restart();
    for (let attempt = 0; attempt < 200 && running.hub.watching === 0; attempt++) await Bun.sleep(50);
    const [later] = await agent('add event "Pendant le rejeu" --col 3', "flux-sideco");
    await until("the event reached the tab", async () =>
      page.evaluate((id) => (window as unknown as { held: unknown[] }).held.length > 0 && Boolean(id), later),
    );
    await Bun.sleep(500);
    await releaseFrames();
    await card(later ?? "").waitFor();
    await until("chosen again after the restart", chosen);
    await page.keyboard.press("Escape");
    await until("left", async () => !(await chosen()));
    forgiveTheCut(before);
  });

  test("a companion restarted with another page: the open tab reloads itself, once", async () => {
    const before = problems.length;
    await mark();
    const reloaded = page.waitForEvent("load", { timeout: 15_000 });
    // The language a page opens in is part of it: started in French, the companion serves another build.
    await restart("fr");
    await reloaded;
    await card(resumed).waitFor();
    expect(await marked()).toBe(false);

    // The page it got is the page served: it stays.
    await mark();
    [latest] = await agent('add event "Session rechargée" --col 3', "flux-sideco");
    await card(latest).waitFor();
    expect(await marked()).toBe(true);
    forgiveTheCut(before);
  });

  test("a reply typed and not sent keeps the tab from reloading: it offers to, and the reply stays", async () => {
    const before = problems.length;
    await agent('note "Et ensuite ?"', "flux-sideco");
    const reply = page.locator(".notes .thread-reply [name^=reply-]");
    await reply.fill("Je cherche encore");
    await mark();
    // Back to the page that opens in English: another build again.
    await restart("en");

    const toast = page.locator(".toast", { hasText: "Sideco was updated." });
    await toast.waitFor({ timeout: 15_000 });
    expect(await marked()).toBe(true);
    expect(await reply.inputValue()).toBe("Je cherche encore");

    // Reloading is theirs to choose, words included.
    const reloaded = page.waitForEvent("load");
    await toast.locator("button", { hasText: "Reload" }).click();
    await reloaded;
    await card(latest).waitFor();
    expect(await marked()).toBe(false);
    forgiveTheCut(before);
  });

  test("the reply once sent, the tab reloads without being asked: nothing is left to lose", async () => {
    const before = problems.length;
    const reply = page.locator(".notes .thread-reply [name^=reply-]");
    // Reloaded, the page opened on its first tab.
    await page.locator("#tab-notes").click();
    await reply.fill("Trouvé");
    await mark();
    await restart("fr");
    await page.locator(".toast", { hasText: "Sideco was updated." }).waitFor({ timeout: 15_000 });
    expect(await marked()).toBe(true);

    // The offer may be gone by then: the tab must not stay the old page for that.
    const reloaded = page.waitForEvent("load", { timeout: 5_000 });
    await reply.press("Enter");
    await reloaded;
    await page.locator("#tab-notes").click();
    await page.locator(".notes", { hasText: "Trouvé" }).waitFor();
    expect(await marked()).toBe(false);
    forgiveTheCut(before);
  });

  test("a reload that does not bring the page served is not tried twice: the tab offers instead", async () => {
    // A copy of another build answers in place of the companion, as a cache in the way would.
    const stale = (await (await fetch(running.url)).text()).replace(
      /(name="sideco-build" content=")[^"]+/,
      "$1stale",
    );
    const thePage = (url: URL): boolean => url.pathname === `${new URL(running.url).pathname}/`;
    await page.route(thePage, (route) => route.fulfill({ contentType: "text/html", body: stale }));
    let loads = 0;
    const count = (): void => void loads++;
    page.on("load", count);
    await page.reload();
    const toast = page.locator(".toast", { hasText: "Sideco was updated." });
    await toast.waitFor();
    // The reload asked for above, then the one the tab tried by itself.
    expect(loads).toBe(2);
    page.off("load", count);

    await page.unroute(thePage);
    const reloaded = page.waitForEvent("load");
    await toast.locator("button", { hasText: "Reload" }).click();
    await reloaded;
    await card(latest).waitFor();
  });

  test("the last board removed brings back the first screen", async () => {
    await agent("board rm flux-sideco");
    await page.locator(".home h1").waitFor();
    expect(await listed()).toEqual([]);
    expect(page.url()).not.toContain("#/b/");
    const [, placed] = await agent(
      'board new "Passage de commande" --id commande\nadd actor "Client" --col 1\nadd event "Commande passée" --col 1',
    );
    await card(placed).waitFor();
  });
});

describe("side panels folded away", () => {
  const width = async (selector: string): Promise<number> =>
    Math.round((await page.locator(selector).boundingBox())?.width ?? 0);
  const folded = (side: "left" | "right") =>
    page.locator(".work").evaluate((w, s) => w.classList.contains(`fold-${s}`), side);

  test("each folds into a rail, by its button or a key, and stays so after a reload", async () => {
    await page.locator(".board-picker select").selectOption("commande");
    // The board made again as the last one: its event, whatever id it was given.
    const board = (await workspace()).boards.find((b) => b.id === "commande");
    const placed = board?.elements.find((e) => e.type === "event")?.id ?? "";
    await card(placed).waitFor();
    const stage = await width(".stage");
    const left = page.locator(".left button.fold");
    expect(await left.getAttribute("aria-expanded")).toBe("true");
    await left.click();
    await until("the left panel is a rail", async () => (await width(".left")) <= 44);
    expect(await left.getAttribute("aria-expanded")).toBe("false");
    expect(await left.getAttribute("aria-label")).toBe("Show the palette");
    // Folded, the palette is still there: a kind of card is one click off.
    await paletteType("Event").click();
    await page.locator("textarea.card-editor").waitFor({ state: "visible" });
    await page.keyboard.press("Escape");
    await page.locator(".stage").click({ position: { x: 600, y: 600 } });
    await page.keyboard.press("]");
    await until("the right panel is a rail", async () => (await width(".right")) <= 44);
    expect(await width(".stage")).toBeGreaterThan(stage + 400);
    await shot("54-panels-folded");

    await page.reload();
    await card(placed).waitFor();
    expect([await folded("left"), await folded("right")]).toEqual([true, true]);
    await page.keyboard.press("[");
    await page.keyboard.press("]");
    await until(
      "both panels are open again",
      async () => !(await folded("left")) && !(await folded("right")),
    );
    await until("the left panel is whole again", async () => (await width(".left")) > 200);

    // < and > too, a key away on a French keyboard, where [ and ] are not (T201): the sign shows the side.
    expect(await left.getAttribute("title")).toBe("Fold the palette (<)");
    await card(placed).focus();
    await page.keyboard.press("<");
    await page.keyboard.press(">");
    expect([await folded("left"), await folded("right")]).toEqual([true, true]);
    expect(
      await page.evaluate(() => document.activeElement?.closest("g.card")?.getAttribute("data-id")),
    ).toBe(placed);
    await page.keyboard.press("<");
    await page.keyboard.press(">");
    expect([await folded("left"), await folded("right")]).toEqual([false, false]);
  });
});

describe("the right panel's tabs by P and a letter (T338, T353)", () => {
  const chosen = async () => page.locator('.tabs [role="tab"][aria-selected="true"]').getAttribute("id");
  const keyOn = () => page.evaluate(() => document.activeElement?.closest("g.card")?.getAttribute("data-id"));

  test("P then a letter opens each tab, the panel too, and the keyboard stays on the board; a digit alone opens none", async () => {
    await page.locator(".board-picker select").selectOption("commande");
    const board = (await workspace()).boards.find((b) => b.id === "commande");
    const placed = board?.elements.find((e) => e.type === "event")?.id ?? "";
    await card(placed).waitFor();
    expect(await page.locator("#tab-history").getAttribute("title")).toBe("History (P then H)");
    const pressBoth = async (first: string, second: string) => {
      await page.keyboard.press(first);
      await page.keyboard.press(second);
    };

    await card(placed).focus();
    const before = await chosen();
    await page.keyboard.press("3");
    expect(await chosen()).toBe(before);
    await pressBoth("p", "h");
    expect(await chosen()).toBe("tab-history");
    expect(await keyOn()).toBe(placed);
    await page.keyboard.press("]");
    await until("the right panel is folded", () =>
      page.locator(".work").evaluate((w) => w.classList.contains("fold-right")),
    );
    await pressBoth("p", "n");
    await until(
      "the right panel is open again",
      async () => !(await page.locator(".work").evaluate((w) => w.classList.contains("fold-right"))),
    );
    expect(await chosen()).toBe("tab-notes");

    // With none chosen and the keyboard on a card, P then D chooses that card and reads it.
    await pressBoth("p", "d");
    await until("Detail reads the card under the keyboard", async () => (await chosen()) === "tab-detail");
    expect(await page.locator("g.card.is-selected").getAttribute("data-id")).toBe(placed);
    // With none chosen and the keyboard on none, the box says why Detail does not open.
    await page.keyboard.press("Escape");
    await until("no card chosen", async () => (await page.locator("g.card.is-selected").count()) === 0);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await pressBoth("p", "n");
    await page.keyboard.press("p");
    expect(await page.locator(".chord-hint .chord-off").textContent()).toContain("Detail");
    await page.keyboard.press("d");
    await until("the box says to choose a card", async () =>
      ((await page.locator(".chord-hint").textContent()) ?? "").includes("Choose a card first"),
    );
    expect(await chosen()).toBe("tab-notes");
    await card(placed).click();
    await until(
      "Detail has the card",
      async () => (await page.locator("#tab-detail").getAttribute("aria-disabled")) === null,
    );
    await pressBoth("p", "s");
    expect(await chosen()).toBe("tab-session");
    await pressBoth("p", "d");
    expect(await chosen()).toBe("tab-detail");
    await page.keyboard.press("Escape");

    // P typed in a text is a letter.
    await page.locator(".pass textarea").fill("");
    await page.locator(".pass textarea").press("p");
    await page.locator(".pass textarea").press("h");
    expect(await page.locator(".pass textarea").inputValue()).toBe("ph");
    expect(await chosen()).not.toBe("tab-history");
    await page.locator(".pass textarea").fill("");
  });

  test("the history is one stop of Tab, the moment shown; the arrows go along it (IX11)", async () => {
    await page.locator("#tab-history").click();
    const moments = page.locator(".history-list button.moment");
    await until("moments listed", async () => (await moments.count()) > 2);
    expect(await page.locator('.history-list button.moment[tabindex="0"]').count()).toBe(1);
    await page.locator('.history-list button.moment[aria-current="step"]').focus();
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement?.classList.contains("moment") ?? false)).toBe(
      false,
    );
    await page.locator("#tab-session").click();
  });

  test("in zen, P and a letter bring the right panel back on its tab", async () => {
    await page.locator(".stage").click({ position: { x: 600, y: 600 } });
    await page.keyboard.press("b");
    await page.keyboard.press("z");
    await until("the page is zen", () => page.locator("#app").evaluate((a) => a.classList.contains("zen")));
    await until("the right panel steps aside", () =>
      page.locator(".work").evaluate((w) => w.classList.contains("away-right")),
    );
    await page.keyboard.press("p");
    await page.keyboard.press("h");
    await until(
      "the right panel is back",
      async () => !(await page.locator(".work").evaluate((w) => w.classList.contains("away-right"))),
    );
    expect(await chosen()).toBe("tab-history");
    await page.keyboard.press("b");
    await page.keyboard.press("z");
    await until(
      "the page is whole again",
      async () => !(await page.locator("#app").evaluate((a) => a.classList.contains("zen"))),
    );
  });
});

describe("zen: the board alone", () => {
  const box = async (selector: string) => (await page.locator(selector).boundingBox()) ?? undefined;
  const zen = () => page.locator("#app").evaluate((a) => a.classList.contains("zen"));
  /** Seen: on the screen, with some room. The chrome that steps aside is moved out of the window or made 0 wide. */
  const seen = async (selector: string): Promise<boolean> => {
    const b = await box(selector);
    return b !== undefined && b.width > 4 && b.height > 4 && b.y + b.height > 0 && b.y < 900;
  };
  // The page is shared: a test that stopped half way must not leave the next ones in zen.
  afterAll(async () => {
    if (await zen()) await page.locator("button.zen-exit").click();
  });

  test("B then N opens the sheet of a new board, its title ready to type (T423)", async () => {
    const [task] = await agent('board new "Clavier" --format kanban --id clavier\nadd task "Taper"');
    await page.locator(".board-picker select").selectOption("clavier");
    await card(task).waitFor();
    await page.locator(".stage").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("b");
    await until(
      "the hint of B names N",
      async () => (await page.locator(".chord-hint").textContent())?.includes("N") ?? false,
    );
    await page.keyboard.press("n");
    const sheet = page.locator("dialog.new-board");
    await until("the sheet of a new board is open", () =>
      sheet.evaluate((d) => (d as HTMLDialogElement).open),
    );
    expect(await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.name)).toBe(
      "title",
    );
    await page.keyboard.press("Escape");
    await until(
      "the sheet is shut",
      async () => !(await sheet.evaluate((d) => (d as HTMLDialogElement).open)),
    );
    await agent("board rm clavier");
    await leftBoard("clavier");
  });

  test("B then Z leaves the board and a word of Claude, the same keys or the button bring the rest back", async () => {
    await page.locator(".board-picker select").selectOption("commande");
    const board = (await workspace()).boards.find((b) => b.id === "commande");
    const placed = board?.elements.find((e) => e.type === "event")?.id ?? "";
    await card(placed).waitFor();
    const stage = (await box(".stage"))?.width ?? 0;
    const enter = page.locator(".top button.zen-enter");
    expect(await enter.getAttribute("aria-pressed")).toBe("false");

    await card(placed).focus();
    await page.keyboard.press("b");
    await page.keyboard.press("z");
    await until("the page is zen", zen);
    await until("the top bar steps aside", async () => !(await seen(".top")));
    await until("the panels step aside", async () => !(await seen(".left")) && !(await seen(".right")));
    expect((await box(".stage"))?.width ?? 0).toBeGreaterThan(stage + 400);
    // What Claude does stays, a word in a corner; what is said to it waits out of sight.
    expect(await seen(".bottom .status")).toBe(true);
    expect(await seen(".bottom .turn")).toBe(false);
    const leave = page.locator("button.zen-exit");
    expect(await leave.isVisible()).toBe(true);
    expect(await leave.getAttribute("title")).toBe("Leave zen (B then Z)");
    // The keyboard stays where it was: the card can still be moved, renamed, linked.
    expect(
      await page.evaluate(() => document.activeElement?.closest("g.card")?.getAttribute("data-id")),
    ).toBe(placed);
    await shot("55-zen");

    // A panel asked for comes back in zen, by its key as by a tab or a detail, and goes away by it.
    await page.keyboard.press("]");
    await until("the right panel is back", () => seen(".right"));
    expect(await zen()).toBe(true);
    await page.keyboard.press("]");
    await until("the right panel is away again", async () => !(await seen(".right")));
    // A note Claude leaves readies its tab, and does not open the panel unasked.
    await agent(`note "Et si le stock manque ?" --on ${placed}`, "commande");
    await until(
      "the Notes tab is ready",
      async () =>
        (await page.locator('.tab[aria-selected="true"]').getAttribute("id"))?.includes("notes") ?? false,
    );
    expect(await seen(".right")).toBe(false);

    // B then B, in zen too, opens the boards' palette over the board (T536); Escape closes it.
    await page.keyboard.press("b");
    await page.keyboard.press("b");
    await page.locator("dialog.board-palette[open]").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("dialog.board-palette").waitFor({ state: "hidden" });
    await card(placed).focus();
    await until("the top bar steps aside again", async () => !(await seen(".top")));

    await page.reload();
    await card(placed).waitFor();
    expect(await zen()).toBe(true);
    await page.locator("button.zen-exit").click();
    await until("the page is whole again", async () => !(await zen()));
    expect(await seen(".top")).toBe(true);
    expect(await seen(".bottom .turn")).toBe(true);
    expect(await page.locator("button.zen-exit").isVisible()).toBe(false);

    await enter.click();
    await until("the button makes it zen", zen);
    // The button it was pressed on steps aside: the keyboard goes to the way out, not out of sight.
    expect(await page.evaluate(() => document.activeElement?.classList.contains("zen-exit"))).toBe(true);
    await page.keyboard.press("b");
    await page.keyboard.press("z");
    await until("B then Z brings the rest back", async () => !(await zen()));
    expect(await enter.getAttribute("aria-pressed")).toBe("false");
  });

  test("after a leading letter, a box says what can follow; B then D asks before removing the board (T353)", async () => {
    await page.locator(".board-picker select").selectOption("commande");
    const board = (await workspace()).boards.find((b) => b.id === "commande");
    const placed = board?.elements.find((e) => e.type === "event")?.id ?? "";
    await card(placed).focus();
    const hint = page.locator(".chord-hint");
    await page.keyboard.press("b");
    await hint.waitFor({ state: "visible" });
    expect(await hint.textContent()).toContain("Z");
    expect(await hint.textContent()).toContain("zen");
    // Another key lets the lead go: the box goes with it, and the key does its own job.
    await page.keyboard.press("ArrowDown");
    await hint.waitFor({ state: "hidden" });
    expect(await zen()).toBe(false);
    await card(placed).focus();
    await page.keyboard.press("b");
    await page.keyboard.press("d");
    const ask = page.locator("dialog[open]");
    await ask.waitFor({ state: "visible" });
    expect(await ask.textContent()).toContain("Remove");
    await ask.getByRole("button", { name: "Cancel" }).click();
    await ask.waitFor({ state: "hidden" });
    expect((await workspace()).boards.some((b) => b.id === "commande")).toBe(true);
    // Shift before the letter keeps the lead: B, then Shift+Z, is zen and back.
    await card(placed).focus();
    await page.keyboard.press("b");
    await page.keyboard.press("Shift+Z");
    await until("zen by B then Shift+Z", zen);
    await page.keyboard.press("b");
    await page.keyboard.press("z");
    await until("the page whole again", async () => !(await zen()));
  });

  test("B then D asks before removing the board even with several cards chosen, which D alone marks done (T353)", async () => {
    const [a, b] = await agent(
      'board new "Plusieurs et B" --format kanban --id plusieurs-b\nadd task "Un" --lane todo\nadd task "Deux" --lane todo',
    );
    await page.locator(".board-picker select").selectOption("plusieurs-b");
    await card(a).click();
    await page.keyboard.press("x");
    await page.keyboard.press("ArrowDown");
    await until("two chosen", async () =>
      ((await page.locator(".chosen-bar").textContent()) ?? "").includes("2 cards chosen"),
    );
    await page.keyboard.press("b");
    await page.keyboard.press("d");
    const ask = page.locator("dialog[open]");
    await ask.waitFor({ state: "visible" });
    await ask.getByRole("button", { name: "Cancel" }).click();
    const board = (await workspace()).boards.find((x) => x.id === "plusieurs-b");
    expect(board?.elements.filter((e) => e.done).map((e) => e.id)).toEqual([]);
    expect(board?.elements.map((e) => e.id)).toEqual([a, b]);
    await page.locator(".board-picker select").selectOption("commande");
    await agent("board rm plusieurs-b");
  });
});

describe("the card toolbar", () => {
  test("stands above its card, or under it when the card above would be hidden", async () => {
    const picker = page.locator(".board-picker select");
    const before = await picker.inputValue();
    const [stock, reserved] = await agent(
      'board new "Barre" --id barre\nadd aggregate "Stock" --col 1\nadd event "Stock réservé" --col 1',
    );
    await page.locator('.board-picker option[value="barre"]').waitFor({ state: "attached" });
    await picker.selectOption("barre");
    await card(reserved).waitFor();
    const tools = page.locator(".card-tools");
    const box = async (locator: ReturnType<typeof page.locator>) => {
      const b = await locator.boundingBox();
      if (!b) throw new Error("not on screen");
      return b;
    };
    // The event has the aggregate right above it: the toolbar goes under.
    await card(reserved).click();
    await tools.waitFor();
    expect((await box(tools)).y).toBeGreaterThanOrEqual(
      (await box(card(reserved))).y + (await box(card(reserved))).height,
    );
    await page.keyboard.press("Escape");
    // Nothing above the aggregate but its row's band: the toolbar stays above.
    await card(stock).click();
    await tools.waitFor();
    const over = await box(tools);
    expect(over.y + over.height).toBeLessThanOrEqual((await box(card(stock))).y);
    await page.keyboard.press("Escape");

    // A card between two others in a lane: the toolbar goes beside it, over neither.
    const [one, two, three] = await agent(
      'board new "Pile" --format kanban --id pile\nadd task "Un" --lane todo\nadd task "Deux" --lane todo\nadd task "Trois" --lane todo',
    );
    await page.locator('.board-picker option[value="pile"]').waitFor({ state: "attached" });
    await picker.selectOption("pile");
    await card(three).waitFor();
    await card(two).click();
    await tools.waitFor();
    const bar = await box(tools);
    for (const other of [one, three]) {
      const r = await box(card(other));
      const meets =
        r.x < bar.x + bar.width &&
        r.x + r.width > bar.x &&
        r.y < bar.y + bar.height &&
        r.y + r.height > bar.y;
      expect(meets).toBe(false);
    }
    await page.keyboard.press("Escape");
    await picker.selectOption(before);
  });

  test("follows its card when the keyboard sends it out of sight, and never stays behind alone", async () => {
    const picker = page.locator(".board-picker select");
    const before = await picker.inputValue();
    await page.setViewportSize({ width: 760, height: 700 });
    // Put back whatever happens: a narrow window left behind fails the tests after this one.
    try {
      const [leave] = await agent(
        'board new "Loin" --format kanban --id loin\nadd task "Partir" --lane todo\nadd task "Rester" --lane todo',
      );
      await page.locator('.board-picker option[value="loin"]').waitFor({ state: "attached" });
      await picker.selectOption("loin");
      await card(leave).waitFor();
      const tools = page.locator(".card-tools");
      const near = async () => {
        const [c, b, seen] = await Promise.all([
          card(leave).boundingBox(),
          tools.boundingBox(),
          page.locator(".canvas-scroll").boundingBox(),
        ]);
        if (!c || !b || !seen) return false;
        const inView = c.x >= seen.x - 1 && c.x + c.width <= seen.x + seen.width + 1;
        const gap = Math.max(
          b.x - (c.x + c.width),
          c.x - (b.x + b.width),
          b.y - (c.y + c.height),
          c.y - (b.y + b.height),
        );
        return inView && gap <= 12;
      };
      await card(leave).click();
      await tools.waitFor();
      // Done sends it to the last lane, out of a narrow window: it is brought into view, its toolbar with it.
      await page.keyboard.press("d");
      await until("the task in Done", async () => (await elementOf("loin", leave))?.lane === "done");
      await until("the card in view, its toolbar beside it", near);
      // The panels fold under 1100 px: until the board's width stops moving, the page may still bring
      // the card back (T154), and a scroll made before that would be undone.
      const width = () => page.locator(".canvas-scroll").evaluate((el) => el.clientWidth);
      let settled = -1;
      await until("the board's width settled", async () => {
        const last = settled;
        await Bun.sleep(400);
        settled = await width();
        return settled === last;
      });
      // Scrolled away from it by hand, the toolbar goes rather than stand alone at the edge.
      await page.locator(".canvas-scroll").evaluate((el) => el.scrollTo({ left: 0 }));
      await until("the toolbar hidden", async () => await tools.isHidden());
    } finally {
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width: 1440, height: 900 });
      await picker.selectOption(before);
    }
  });

  test("Tab from a chosen card enters its toolbar directly, without walking the lane headings first (T296)", async () => {
    const picker = page.locator(".board-picker select");
    const before = (await picker.count()) > 0 ? await picker.inputValue() : "";
    try {
      const [task] = await agent(
        'board new "Tab ordre" --format kanban --id tabordre\nadd task "Choisie" --lane todo',
      );
      await page.locator('.board-picker option[value="tabordre"]').waitFor({ state: "attached" });
      await picker.selectOption("tabordre");
      await card(task).waitFor();
      await card(task).click();
      await page.locator(".card-tools").waitFor();

      await page.keyboard.press("Tab");
      const inTools = await page.evaluate(() => Boolean(document.activeElement?.closest(".card-tools")));
      expect(inTools).toBe(true);

      await page.keyboard.press("Shift+Tab");
      const backOnCard = await page.evaluate(
        (id) => document.activeElement?.getAttribute("data-id") === id,
        task,
      );
      expect(backOnCard).toBe(true);

      await page.keyboard.press("Escape");
      await page.locator(".card-tools").waitFor({ state: "hidden" });
      await page.keyboard.press("Tab");
      const onHeading = await page.evaluate(() =>
        Boolean(document.activeElement?.matches("text.lane-label")),
      );
      expect(onHeading).toBe(true);
    } finally {
      await page.keyboard.press("Escape");
      if (before) await picker.selectOption(before);
    }
  });
});

describe("what Claude changed while the reader was away", () => {
  // A page of its own: its storage starts empty, and it has heard the whole journal.
  let shared: Page;
  beforeAll(async () => {
    shared = page;
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(4000);
    await slowDown(page);
    // In English whatever the companion's language is by now: the words are part of what is checked.
    await page.addInitScript(() => localStorage.setItem("sideco.lang", "en"));
    await page.goto(running.url);
  });
  afterAll(async () => {
    await page.close();
    page = shared;
  });
  const bar = () => page.locator(".visit-bar");
  const show = async (board: string, title: string) => {
    // The picker learns of a board Claude just made a moment later: chosen too early, it would not move.
    await page.locator(`.board-picker option[value="${board}"]`).waitFor({ state: "attached" });
    await page.locator(".board-picker select").selectOption(board);
    // Drawn, not only chosen: a card of the same id on the board before would not tell them apart.
    await page.locator(`svg[aria-label="Cards of “${title}”"]`).waitFor({ state: "attached" });
  };

  let [placed, paid] = ["", ""];

  test("back on a board, the page says what Claude changed there meanwhile, and marks it", async () => {
    [placed] = await agent(
      'board new "Visite" --id visite\nadd event "Commande passée" --col 1\nadd event "Stock réservé" --col 2',
    );
    await agent('board new "Ailleurs" --id ailleurs\nadd event "Autre chose" --col 1');
    await show("visite", "Visite");
    expect(await bar().isHidden()).toBe(true);
    await show("ailleurs", "Ailleurs");
    // While the reader looks elsewhere, Claude works on the first board.
    [paid] = await agent(
      `rename ${placed} "Commande validée"\nadd event "Paiement accepté" --col 3`,
      "visite",
    );
    // The page has heard it all: the board on screen keeps its last look at the newest event.
    const seq = (await workspace()).seq;
    await until("the page has heard Claude's changes", async () => {
      const seen = await page.evaluate(() => localStorage.getItem("sideco.seen") ?? "{}");
      return (JSON.parse(seen) as Record<string, number>).ailleurs === seq;
    });
    await show("visite", "Visite");
    await card(paid).waitFor();
    await bar().waitFor({ state: "visible" });
    expect(await bar().textContent()).toContain("Since your last visit, Claude made 2 changes here.");
    const marked = await page
      .locator("g.card.is-new")
      .evaluateAll((gs) => gs.map((g) => g.getAttribute("data-id")));
    expect(marked.sort()).toEqual([placed, paid].sort());
    expect(await card(placed).getAttribute("aria-label")).toContain(
      "Changed by Claude since your last visit",
    );
    expect(await page.locator("g.card.is-new", { has: page.locator("text") }).count()).toBe(2);
    // A sign of its own, in a corner: not the dashed ring a note or a link points with.
    const sign = card(placed).locator(".card-changed");
    expect(await sign.count()).toBe(1);
    expect(await sign.locator("title").textContent()).toBe("Changed by Claude since your last visit");
    expect(
      await card(placed)
        .locator(".card-shape")
        .evaluate((shape) => getComputedStyle(shape).strokeDasharray),
    ).toBe("none");
    // The bar goes from one changed card to the next, round to the first.
    const next = bar().getByRole("button", { name: "Next changed card (2)" });
    const focused = () => page.evaluate(() => document.activeElement?.getAttribute("data-id") ?? null);
    await next.click();
    await until("on the first changed card", async () => (await focused()) === placed);
    await next.click();
    await until("on the second", async () => (await focused()) === paid);
    await next.click();
    await until("round to the first", async () => (await focused()) === placed);
    await shot("59-since-last-visit");

    // In History, the moments missed stand out.
    await bar().getByRole("button", { name: "See them in History" }).click();
    expect(await page.locator("#tab-history").getAttribute("aria-selected")).toBe("true");
    expect(await page.locator(".moment-missed").count()).toBe(2);

    // Seen: the marks go, and a reload has nothing new to say.
    await bar().getByRole("button", { name: "Got it" }).click();
    await bar().waitFor({ state: "hidden" });
    expect(await page.locator("g.card.is-new").count()).toBe(0);
    expect(await page.locator(".moment-missed").count()).toBe(0);
    await page.reload();
    await card(paid).waitFor();
    expect(await bar().isHidden()).toBe(true);
  });

  test("what Claude does while the board is on screen is seen arriving, not reported as missed", async () => {
    const [sent] = await agent('add event "Facture envoyée" --col 4', "visite");
    await card(sent).waitFor();
    expect(await bar().isHidden()).toBe(true);
    expect(await page.locator("g.card.is-new").count()).toBe(0);
    await page.reload();
    await card(sent).waitFor();
    expect(await bar().isHidden()).toBe(true);
  });
});

describe("two sessions on one project", () => {
  const OTHER = "s2";
  const picker = () => page.locator(".session-picker select");
  const prompts = () => page.locator(".session .turns .prompt").count();

  test("one session alone needs no choosing", async () => {
    expect(await picker().count()).toBe(0);
  });

  test("a second session started and never spoken to is not offered (T195)", async () => {
    await runHook(
      { session_id: OTHER, cwd: root, hook_event_name: "SessionStart", source: "startup" },
      {},
      false,
    );
    await until("the session recorded", async () => (await workspace()).sessions.some((s) => s.id === OTHER));
    expect(await picker().count()).toBe(0);
  });

  test("a second session gives a choice, by name, and the one chosen is the one the page tells about", async () => {
    await runHook(
      { session_id: OTHER, cwd: root, hook_event_name: "UserPromptSubmit", prompt: "Une question" },
      {},
      false,
    );
    const named = await fetch(`${running.url}/api/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        actor: "agent",
        session: OTHER,
        commands: [{ kind: "name-session", name: "sideco-ui" }],
      }),
    });
    expect(named.ok).toBe(true);
    await until(
      "the second session, by its name",
      async () => (await picker().locator("option").allTextContents()).join() === `${SESSION},sideco-ui`,
    );
    const before = await prompts();
    expect(before).toBeGreaterThan(0);

    await picker().selectOption({ label: "sideco-ui" });
    const asked = () => page.locator(".session .turns .prompt").allTextContents();
    await until("the chosen session's turns", async () => (await asked()).join().endsWith(" Une question"));
    // Handed over from the page, the turn goes to the session chosen, not to the board's last writer.
    expect(await page.locator(".pass button").getAttribute("title")).toContain("To the session sideco-ui");
    // With a choice of sessions, the button itself says which one the turn goes to (S337).
    expect(await page.locator(".pass button.primary").textContent()).toBe("Send to Claude · sideco-ui");
    expect(await page.locator(".pass-to").count()).toBe(0);
    // Beside the field that writes to it, named as the board is: its name as text, the list over it (S522, T660).
    expect(
      await page.locator(".turn .session-picker + form.pass").count(),
      "the session's picker just before the field",
    ).toBe(1);
    expect(await page.locator(".session-picker .session-title").textContent()).toBe("sideco-ui");
    // In the session's colour, drawn from its name: the same after a reload, its name said in both themes (T661).
    const tint = () => page.locator(".session-title").evaluate((el) => getComputedStyle(el).backgroundColor);
    const chosenTint = await tint();
    expect(chosenTint).not.toBe("rgba(0, 0, 0, 0)");
    await page.locator(".pass textarea").fill("Pour la session choisie");
    await page.locator(".pass textarea").press("Enter");
    await until("the turn handed over", async () =>
      (await workspace()).boards.some((b) => b.turn?.message === "Pour la session choisie"),
    );
    const turn = (await workspace()).boards.find((b) => b.turn?.message === "Pour la session choisie")?.turn;
    expect(turn?.target).toBe(OTHER);
    // Chosen once, kept: a reload shows the same session.
    await page.reload();
    await picker().waitFor();
    expect(await picker().inputValue()).toBe(OTHER);
    expect(await tint()).toBe(chosenTint);
    await page.emulateMedia({ colorScheme: "dark" });
    try {
      expect(await page.locator(".session-title").isVisible()).toBe(true);
      expect(await page.locator(".session-title").textContent()).toBe("sideco-ui");
      await shot("t661-session-dark");
    } finally {
      await page.emulateMedia({ colorScheme: "light" });
    }
    await until("the chosen session's turns again", async () =>
      (await asked()).join().endsWith(" Une question"),
    );

    await picker().selectOption(SESSION);
    await until("the first session back", async () => (await prompts()) === before);
    // A session without a name is said as elsewhere on the page: its folder, then the start of its id.
    expect(await page.locator(".pass button.primary").textContent()).toMatch(
      new RegExp(`^Send to Claude · .+ · ${SESSION}$`),
    );
  });

  test("with two sessions, a long status and changes not read, nothing of the bottom bar goes over another (T718)", async () => {
    await picker().waitFor();
    // The longest the bar says: Claude silent for a while, and when it will read what it has not.
    const fill = () =>
      page.evaluate(() => {
        const status = document.querySelector(".bottom .status-text");
        if (status)
          status.textContent =
            "No word from Claude for over 5 min. If it was interrupted (Esc), write to it in the terminal.";
        // As the page draws it when Claude is busy: the count, then when Claude will read them.
        const pending = document.querySelector("p.pending");
        const when =
          pending?.querySelector(".pending-when") ?? pending?.appendChild(document.createElement("span"));
        when?.classList.add("pending-when");
        if (when)
          when.textContent =
            " · Claude will read them after its current action, or at your next message in the terminal if it was interrupted.";
      });
    const boxes = () =>
      page.evaluate(() => {
        const box = (selector: string) => {
          const r = document.querySelector(selector)?.getBoundingClientRect();
          return r && { l: r.left, r: r.right, t: r.top, b: r.bottom, h: r.height };
        };
        type Box = NonNullable<ReturnType<typeof box>>;
        // A box not drawn is no proof: it counts as going over.
        const over = (a?: Box, b?: Box) => !a || !b || (a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b);
        const picker = box(".turn .session-picker");
        const send = box(".pass button.primary");
        const field = box(".pass textarea");
        const pending = box("p.pending");
        const count = document.querySelector<HTMLElement>(".pending-count");
        return {
          overlaps: [over(picker, send), over(picker, field), over(pending, field), over(pending, picker)],
          inWindow: !!send && send.r <= innerWidth,
          oneLine: (pending?.h ?? 99) < 26,
          // The count is still read: some of it at the narrowest, whole where there is room.
          countShown:
            !!count &&
            !!pending &&
            Math.min(count.getBoundingClientRect().right, pending.r) - count.getBoundingClientRect().left >
              40,
          countWhole:
            !!count &&
            !!pending &&
            count.scrollWidth <= count.clientWidth &&
            count.getBoundingClientRect().right <= pending.r,
          // The long words are those painted when measured, not taken back by a repaint.
          stillLong: (document.querySelector(".bottom .status-text")?.textContent?.length ?? 0) > 60,
          says: document.querySelector(".turn-says")?.getBoundingClientRect().width ?? 0,
        };
      });
    try {
      for (const [width, whole] of [
        [1440, true],
        [1001, false],
      ] as const) {
        await page.setViewportSize({ width, height: 900 });
        await fill();
        const { says, countWhole, ...seen } = await boxes();
        expect(seen, `at ${width} px`).toEqual({
          overlaps: [false, false, false, false],
          inWindow: true,
          oneLine: true,
          countShown: true,
          stillLong: true,
        });
        if (whole) expect(countWhole, `the count whole at ${width} px`).toBe(true);
      }
      // A long line typed in the field takes nothing from what Claude has not read.
      await page.setViewportSize({ width: 1440, height: 900 });
      await fill();
      const before = (await boxes()).says;
      await page.locator(".pass textarea").fill("Un message long, ".repeat(10));
      await fill();
      expect(Math.abs((await boxes()).says - before), "the same room, typed or not").toBeLessThan(2);
      await page.locator(".pass textarea").fill("");
      await shot("t718-bottom-bar");
    } finally {
      await page.setViewportSize({ width: 1440, height: 900 });
    }
  });

  test("B gives the list of boards the keyboard, S the list of sessions; chosen or left, the keyboard is back on the board (T275, T273)", async () => {
    const holds = () => page.evaluate(() => (document.activeElement as HTMLSelectElement | null)?.name ?? "");
    const onCard = () =>
      page.evaluate(() => document.activeElement?.closest("g.card")?.getAttribute("data-id") ?? "");
    const first = (await page.locator("g.card").first().getAttribute("data-id")) ?? "";
    await card(first).focus();
    await page.keyboard.press("s");
    await until("the list of sessions holds the keyboard", async () => (await holds()) === "session");
    // Escape leaves the list for the card the keyboard came from.
    await page.keyboard.press("Escape");
    await until("the card has the keyboard back", async () => (await onCard()) === first);
    // Another session chosen, the page draws its list anew: the keyboard is back on the card, not nowhere.
    await page.keyboard.press("s");
    await until("the list of sessions again", async () => (await holds()) === "session");
    await picker().selectOption({ label: "sideco-ui" });
    await until("the card has the keyboard after the choice", async () => (await onCard()) === first);
    await picker().selectOption(SESSION);
    // Another board chosen: the keyboard is on a card of that board.
    const boards = page.locator(".board-picker select");
    const shown = await boards.inputValue();
    const other = (await boards
      .locator("option")
      .evaluateAll(
        (all, now) => all.map((o) => (o as HTMLOptionElement).value).find((v) => v !== "" && v !== now),
        shown,
      )) as string;
    await card(first).focus();
    // B then B: the boards' palette on a computer (T536); the board typed, Enter goes there.
    await page.keyboard.press("b");
    await page.keyboard.press("b");
    await page.locator("dialog.board-palette input").waitFor();
    await page.keyboard.type(other);
    await page.keyboard.press("Enter");
    await until("the other board is drawn", async () => (await card(first).count()) === 0);
    await until("a card of the other board holds the keyboard", async () => (await onCard()) !== "");
    expect(await boards.inputValue()).toBe(other);
    await page.locator(".board-picker select").selectOption(shown);
    await card(first).waitFor();
    await card(first).focus();
  });

  test("a list the keyboard goes to while the page settles after another choice keeps it (T323)", async () => {
    // Choosing a session gives the keyboard back to the board a few frames later; B then B meanwhile must win.
    const held = await page.evaluate(async () => {
      const sessions = document.querySelector<HTMLSelectElement>('select[name="session"]');
      const boards = document.querySelector<HTMLSelectElement>('select[name="board"]');
      if (!sessions || !boards) return "no lists";
      sessions.dispatchEvent(new Event("change"));
      boards.focus();
      for (let frame = 0; frame < 10; frame++) await new Promise((done) => requestAnimationFrame(done));
      return (document.activeElement as HTMLSelectElement | null)?.name ?? "";
    });
    expect(held).toBe("board");
  });

  test("a session that ends leaves the choice when it is not the one shown", async () => {
    // One session alone has no list: S is then no key of the page.
    await page.locator("g.card").first().focus();
    await runHook({ session_id: OTHER, cwd: root, hook_event_name: "SessionEnd", reason: "exit" }, {}, false);
    await until("the picker gone", async () => (await picker().count()) === 0);
    await page.keyboard.press("s");
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("SELECT");
    // One session alone: the button names none.
    expect(await page.locator(".pass button.primary").textContent()).toBe("Send to Claude");
  });
});

describe("a lane's subtitle and a plan's axes, rewritten by the mouse", () => {
  const boardOf = async (id: string) => (await workspace()).boards.find((b) => b.id === id);
  const editor = () => page.locator("textarea.card-editor");

  test("a lane without a subtitle offers one under the pointer; written, then emptied, it comes and goes", async () => {
    const [there] = await agent(
      'board new "Sous-titres" --format kanban --id colonnes-t118\nadd task "Là" --lane doing',
    );
    await page.locator(".board-picker select").selectOption("colonnes-t118");
    await card(there).waitFor();
    const blank = page.locator('.layer-heads .lane-hint-blank[data-lane="doing"]');
    expect(await blank.evaluate((el) => getComputedStyle(el).opacity)).toBe("0");
    await page.locator('.layer-heads .lane-label[data-lane="doing"]').hover();
    await until(
      "the offer shows",
      async () => (await blank.evaluate((el) => getComputedStyle(el).opacity)) === "1",
    );
    expect(await blank.textContent()).toBe("Add a subtitle");
    await blank.dblclick();
    await typeInEditor("Ce qui avance");
    await until(
      "the lane has its subtitle",
      async () => (await boardOf("colonnes-t118"))?.hints?.doing === "Ce qui avance",
    );
    const hint = page.locator('.layer-heads .lane-hint[data-lane="doing"]');
    await until("the subtitle drawn", async () => (await hint.textContent()) === "Ce qui avance");

    await hint.dblclick();
    expect(await editor().inputValue()).toBe("Ce qui avance");
    await typeInEditor("");
    await until(
      "the subtitle gone",
      async () => (await boardOf("colonnes-t118"))?.hints?.doing === undefined,
    );
    await until("the offer back", async () => (await blank.count()) === 1);
  });

  test("the page keeps what only some readers see out of the others' way, and its lane headings readable", async () => {
    // A stylesheet that lost its rules once showed all of this: black headings, the skip link and the spoken lines.
    const looks = await page.evaluate(() => {
      const style = (selector: string) => {
        const el = document.querySelector(selector);
        return el ? getComputedStyle(el) : undefined;
      };
      return {
        strip: style(".layer-heads .heads-lane-strip")?.fill,
        skip: style(".skip")?.transform,
        spoken: style(".spoken")?.width,
        card: style("g.card")?.cursor,
      };
    });
    expect(looks.strip).not.toBe("rgb(0, 0, 0)");
    expect(looks.skip).not.toBe("none");
    expect(looks.spoken).toBe("1px");
    expect(looks.card).toBe("grab");
  });

  test("an axis takes a new name and new words at its ends; emptied, each gives the workshop's back", async () => {
    const [one] = await agent(
      'board new "Axes" --format impact-effort --id axes-t118\nadd item "Un" --lane quick',
    );
    await page.locator(".board-picker select").selectOption("axes-t118");
    await card(one).waitFor();
    const label = page.locator('.band-axis .axis-label[data-axis="y"]');
    await label.dblclick();
    expect(await editor().inputValue()).toBe("Impact");
    await typeInEditor("Valeur");
    await until("the axis renamed", async () => (await label.textContent()) === "Valeur →");
    expect((await boardOf("axes-t118"))?.axes?.y?.label).toBe("Valeur");
    // Renamed, the plan is called by its axes in the palette, and the keys say them.
    expect(await page.locator(".palette h2").textContent()).toBe("Valeur / Effort");
    await page.locator("body").press("?");
    await until("the keys say the axis", async () =>
      ((await page.locator("dialog.keys").textContent()) ?? "").includes("↑ ↓ valeur, ← → effort"),
    );
    await page.keyboard.press("Escape");

    // The editor opens on the word it replaces, above the axis across the bottom, clear of the footer.
    const across = page.locator('.band-axis .axis-bound[data-axis="x"][data-bound="low"]');
    await across.dblclick();
    const [word, field, footer] = await Promise.all([
      across.boundingBox(),
      editor().boundingBox(),
      page.locator(".bottom").boundingBox(),
    ]);
    if (!word || !field || !footer) throw new Error("not on screen");
    expect(Math.abs(field.x - word.x)).toBeLessThanOrEqual(12);
    expect(field.y + field.height).toBeLessThanOrEqual(word.y + 2);
    expect(field.y + field.height).toBeLessThanOrEqual(footer.y);
    await page.keyboard.press("Escape");
    const low = page.locator('.band-axis .axis-bound[data-axis="y"][data-bound="low"]');
    await low.dblclick();
    expect(await editor().inputValue()).toBe("low");
    await typeInEditor("faible");
    await until("the start renamed", async () => (await low.textContent()) === "faible");
    expect((await boardOf("axes-t118"))?.axes?.y).toEqual({ label: "Valeur", low: "faible" });

    await low.dblclick();
    await typeInEditor("");
    await until("the start given back", async () => (await low.textContent()) === "low");
    await label.dblclick();
    await typeInEditor("");
    await until("the axis given back", async () => (await label.textContent()) === "Impact →");
    expect((await boardOf("axes-t118"))?.axes?.y).toBeUndefined();
    expect(await page.locator(".palette h2").textContent()).toBe("Impact / Effort");
  });
});

describe("a plan's axes, from the keyboard", () => {
  const boardOf = async (id: string) => (await workspace()).boards.find((b) => b.id === id);
  const editor = () => page.locator("textarea.card-editor");

  test("each word of an axis is a key stop: Enter or F2 writes it on one line, and the keyboard comes back to it", async () => {
    const [one] = await agent(
      'board new "Axes clavier" --format impact-effort --id axes-t157\nadd item "Un" --lane quick\naxis y "Valeur"',
    );
    await page.locator(".board-picker select").selectOption("axes-t157");
    await card(one).waitFor();
    const label = page.locator('.band-axis .axis-label[data-axis="y"]');
    await until("the axis named by the board", async () =>
      ((await label.getAttribute("aria-label")) ?? "").includes("Valeur"),
    );
    expect(await label.getAttribute("tabindex")).toBe("0");
    // Its ends too, said by what they are.
    const low = page.locator('.band-axis .axis-bound[data-axis="y"][data-bound="low"]');
    expect(await low.getAttribute("tabindex")).toBe("0");
    expect(await low.getAttribute("aria-label")).toBe("Where the axis starts: low");

    await label.focus();
    await page.keyboard.press("Enter");
    await editor().waitFor({ state: "visible" });
    expect(await editor().inputValue()).toBe("Valeur");
    // One word, one line.
    expect((await editor().boundingBox())?.height ?? 99).toBeLessThanOrEqual(40);
    await page.keyboard.press("Escape");
    await until("the keyboard back on the axis", async () =>
      page.evaluate(() => document.activeElement?.getAttribute("data-axis") === "y"),
    );

    await low.focus();
    await page.keyboard.press("F2");
    await editor().waitFor({ state: "visible" });
    expect(await editor().inputValue()).toBe("low");
    await page.keyboard.type("faible");
    await page.keyboard.press("Enter");
    await until("the start written", async () => (await boardOf("axes-t157"))?.axes?.y?.low === "faible");
    await until("drawn as a word of the axis", async () => (await low.textContent()) === "faible");
    await until("the keyboard on it", async () =>
      page.evaluate(
        () =>
          document.activeElement?.getAttribute("data-axis") === "y" &&
          document.activeElement?.getAttribute("data-bound") === "low",
      ),
    );
  });
});

describe("a story and the tasks that split it (S323)", () => {
  test("a pile of five or more is drawn short, a token saying how many; open, it shows every card (T461)", async () => {
    const [top, , , , , other] = await agent(
      [
        'board new "Grosse pile" --format retro --id pile-t461',
        ...["Un", "Deux", "Trois", "Quatre", "Cinq"].map(
          (word, i) => `add point "${word}" --lane went-badly --alias p${i}`,
        ),
        'add point "Ailleurs" --lane went-well',
        "gather @p0 @p1 @p2 @p3 @p4",
      ].join("\n"),
    );
    await page.locator(".board-picker select").selectOption("pile-t461");
    await card(top).waitFor();
    await card(other).click();
    await until(
      "the token says five",
      async () => (await card(top).locator(".card-pile-count").textContent()) === "×5",
    );
    expect(await card(top).locator(".card-sheet.is-more").count()).toBe(1);
    await card(top).click();
    await until("open, no token", async () => (await card(top).locator(".card-pile-count").count()) === 0);
    await agent("board rm pile-t461");
  });

  test("a pile opens for the card chosen, its cards one under another; another card chosen shuts it (T459)", async () => {
    const [top, long, agenda, other] = await agent(
      [
        'board new "Pile" --format retro --id pile-t459',
        'add point "Trop de réunions" --lane went-badly --alias a',
        'add point "Réunions trop longues" --lane went-badly --alias b',
        'add point "Sans ordre du jour" --lane went-badly --alias c',
        'add point "Bonne entraide" --lane went-well',
        "gather @a @b @c",
      ].join("\n"),
    );
    await page.locator(".board-picker select").selectOption("pile-t459");
    await card(top).waitFor();
    await card(long).waitFor({ state: "detached" });
    // Chosen, the pile opens: each of its cards is read, under its top.
    await card(top).click();
    await card(long).waitFor();
    await card(agenda).waitFor();
    expect(await card(top).locator(".card-sheet").count()).toBe(0);
    expect(await card(long).locator(".card-kin").textContent()).toBe(`↳ ${top}`);
    // One of its cards chosen keeps it open.
    await card(agenda).click();
    await page.waitForTimeout(100);
    expect(await card(long).count()).toBe(1);
    // Another card chosen, the keyboard on it, the pile shuts, as a folded column does (S307).
    await card(other).click();
    await card(long).waitFor({ state: "detached" });
    expect(await card(top).locator(".card-sheet").count()).toBe(2);
    await agent("board rm pile-t459");
  });

  test("a card of a pile, chosen, is put on top from its Detail tab: the pile is seen by it, and Claude is told (T460)", async () => {
    const [first, second, third] = await agent(
      [
        'board new "Dessus" --format retro --id pile-t460',
        'add point "Trop de réunions" --lane went-badly --alias a',
        'add point "Réunions trop longues" --lane went-badly --alias b',
        'add point "Réunions : la synthèse" --lane went-badly --alias c',
        "gather @a @b @c",
      ].join("\n"),
    );
    await page.locator(".board-picker select").selectOption("pile-t460");
    await card(first).click();
    await card(third).click();
    await page.getByRole("tab", { name: "Detail" }).click();
    await page.locator(".card-panel").getByRole("button", { name: "Put on top of its pile" }).click();
    await until(
      "the synthesis on top",
      async () => (await card(second).locator(".card-kin").textContent()) === `↳ ${third}`,
    );
    // On top, the button is gone; Claude is told the pile's new top.
    await page.locator(".card-panel .pile-top").waitFor({ state: "detached" });
    expect(await pending()).toContain(`~ ${third} put on top of ${first}, ${second}`);
    await agent("board rm pile-t460");
  });

  test("a card of a pile, chosen, is taken out of it from its Detail tab; of two, both go; Undo gathers them again (T666)", async () => {
    const [first, second, third] = await agent(
      [
        'board new "Sortir" --format retro --id pile-t666',
        'add point "Trop de réunions" --lane went-badly --alias a',
        'add point "Réunions trop longues" --lane went-badly --alias b',
        'add point "Réunions : la synthèse" --lane went-badly --alias c',
        "gather @a @b @c",
      ].join("\n"),
    );
    const groupOf = async (id: string) => (await elementOf("pile-t666", id))?.group;
    const out = page.locator(".card-panel").getByRole("button", { name: "Take out of its pile" });
    try {
      await page.locator(".board-picker select").selectOption("pile-t666");
      await card(first).click();
      await card(third).click();
      await page.getByRole("tab", { name: "Detail" }).click();
      // In the dark theme too, its words read on the panel's ground.
      await page.emulateMedia({ colorScheme: "dark" });
      try {
        const [ink, ground] = await out.evaluate((el) => [
          getComputedStyle(el).color,
          getComputedStyle(el.closest(".card-panel") ?? document.body).backgroundColor,
        ]);
        expect(ink).not.toBe(ground);
        expect(await out.textContent()).toBe("Take out of its pile");
      } finally {
        await page.emulateMedia({ colorScheme: "light" });
      }
      // Pressed by the keyboard, it leaves the keyboard on the board, not on the page.
      await out.focus();
      await page.keyboard.press("Enter");
      await until(
        "the synthesis out, the two others still one pile",
        async () => (await groupOf(third)) === undefined,
      );
      expect(await groupOf(first)).toBe(await groupOf(second));
      expect(await groupOf(first)).toBeDefined();
      expect(await pending()).toContain(`~ ${third} out of its group`);
      // Out of a pile, no more to take it out of.
      await out.waitFor({ state: "detached" });
      await until("the keyboard not on the page", async () =>
        page.evaluate(() => document.activeElement !== document.body),
      );
      // Of two, the last one left is no pile: both go, at once.
      await card(first).click();
      await card(second).click();
      await out.click();
      await until(
        "no pile left",
        async () => (await groupOf(first)) === undefined && (await groupOf(second)) === undefined,
      );
      // One gesture, one undo.
      await page.locator(".undo button").first().click();
      await until("the two together again", async () => (await groupOf(first)) !== undefined);
      expect(await groupOf(first)).toBe(await groupOf(second));
      // A button with no key: the keys sheet does not list it.
      await page.locator("body").press("?");
      const sheet = page.locator("dialog.keys");
      await sheet.waitFor({ state: "visible" });
      expect(await sheet.textContent()).not.toContain("pile");
      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "hidden" });
    } finally {
      await agent("board rm pile-t666");
    }
  });

  test("folded, a story's tasks come under it, a little in; Z gives the plain view back (T457)", async () => {
    const [story, first, second] = await agent(
      'board new "Replié" --format kanban --id replie-t457\nadd story "Payer en ligne" --alias s\nadd task "Brancher la banque" --from @s\nadd task "Écran de paiement" --from @s',
    );
    await page.locator(".board-picker select").selectOption("replie-t457");
    await card(second).waitFor();
    const box = async (id: string) => {
      const b = await card(id).boundingBox();
      if (!b) throw new Error(`no box for ${id}`);
      return b;
    };
    const fold = page.locator(".palette button.fold-switch");
    expect(await fold.getAttribute("aria-pressed")).toBe("false");
    // The switch holds its word whole: it does not run into « Keys and gestures » beside it (T501).
    expect(await fold.evaluate((b) => b.scrollWidth <= b.clientWidth)).toBe(true);
    expect((await box(first)).x).toBe((await box(story)).x);
    await fold.click();
    await until("folded", async () => (await fold.getAttribute("aria-pressed")) === "true");
    // The cards slide to their place: read once they stand still there.
    await until("the tasks a little in, right under the story", async () => {
      const [s, t1, t2] = [await box(story), await box(first), await box(second)];
      // The boxes take in what a card wears around it: read by their left side and their top; the unit test holds the sizes.
      const under = t1.y > s.y && t1.y - s.y < s.height + 6 && t2.y > t1.y;
      return t1.x - s.x > 8 && t1.x - s.x < 30 && Math.abs(t2.x - t1.x) < 1 && under;
    });
    await page.keyboard.press("Control+z");
    await until("plain again", async () => (await fold.getAttribute("aria-pressed")) === "false");
    // The cards slide back to their place.
    await until(
      "the tasks back in line",
      async () => Math.abs((await box(first)).x - (await box(story)).x) < 1,
    );
    await agent("board rm replie-t457");
  });

  test("the board's menu and B then F fold a kanban's tasks and lay them out again; a board that cannot fold has neither (T589)", async () => {
    await agent(
      'board new "Menu" --format kanban --id replie-t589\nadd story "Payer en ligne" --alias s\nadd task "Brancher la banque" --from @s',
    );
    const item = (words: string) => page.locator(".board-menu .menu-items button", { hasText: words });
    try {
      await page.locator(".board-picker select").selectOption("replie-t589");
      const fold = page.locator(".palette button.fold-switch");
      await until("plain", async () => (await fold.getAttribute("aria-pressed")) === "false");
      await page.locator(".board-menu summary").click();
      await item("Fold each story's tasks under it").click();
      await until("folded by the menu", async () => (await fold.getAttribute("aria-pressed")) === "true");
      await page.locator(".board-menu summary").click();
      await item("Lay the cards out in their order").click();
      await until("plain by the menu", async () => (await fold.getAttribute("aria-pressed")) === "false");
      await page.locator(".stage").click({ position: { x: 600, y: 600 } });
      await page.keyboard.press("b");
      await page.keyboard.press("f");
      await until("folded by B then F", async () => (await fold.getAttribute("aria-pressed")) === "true");
      await page.keyboard.press("b");
      await page.keyboard.press("f");
      await until("plain by B then F", async () => (await fold.getAttribute("aria-pressed")) === "false");
      // The keys sheet says it, on the row of B then Z, on one line: the sheet holds without a scroll (T318).
      await page.locator("body").press("?");
      const row = page.locator("dialog.keys dd", { hasText: "F folds the tasks" });
      await row.waitFor();
      const one = await page
        .locator("dialog.keys dd")
        .first()
        .evaluate((d) => d.getBoundingClientRect().height);
      expect(await row.evaluate((d) => d.getBoundingClientRect().height)).toBe(one);
      await page.keyboard.press("Escape");
    } finally {
      await agent("board rm replie-t589");
    }
    await agent('board new "Pas de tâches" --id plat-t589\nadd event "Payée" --col 1');
    try {
      await page.locator(".board-picker select").selectOption("plat-t589");
      await page.locator(".board-menu summary").click();
      expect(await item("Fold each story's tasks under it").count()).toBe(0);
      await page.keyboard.press("Escape");
    } finally {
      await agent("board rm plat-t589");
    }
  });

  test("folded, a card moved into a block becomes a task of its story; one Undo frees it (T480)", async () => {
    const [story, , free] = await agent(
      'board new "Bloc" --format kanban --id bloc-t480\nadd story "Payer en ligne" --alias s\nadd task "Brancher la banque" --from @s\nadd task "Relire le contrat"\nview folded',
    );
    await page.locator(".board-picker select").selectOption("bloc-t480");
    await card(free).waitFor();
    const kin = card(free).locator(".card-kin");
    expect(await kin.count()).toBe(0);
    // Under the block's last task: Shift and ↑ put it inside, so it becomes the story's.
    await card(free).focus();
    await page.keyboard.press("Shift+ArrowUp");
    await until(
      "the card is the story's",
      async () => (await kin.count()) === 1 && (await kin.textContent()) === `↳ ${story}`,
    );
    await page.keyboard.press("Control+z");
    await until("free again", async () => (await kin.count()) === 0);
    await agent("board rm bloc-t480");
  });

  test("folded, Shift+↓ takes the last task of a lane's last block out at its foot; one Undo puts it back (T481)", async () => {
    const [, story, , last] = await agent(
      'board new "Pied" --format kanban --id pied-t481\nadd task "Libre"\nadd story "Payer en ligne" --alias s\nadd task "Brancher la banque" --from @s\nadd task "Écran de paiement" --from @s\nview folded',
    );
    await page.locator(".board-picker select").selectOption("pied-t481");
    await card(last).waitFor();
    const kin = card(last).locator(".card-kin");
    await until("the task is the story's", async () => (await kin.textContent()) === `↳ ${story}`);
    await card(last).focus();
    await page.keyboard.press("Shift+ArrowDown");
    await until("out of the block", async () => (await kin.count()) === 0);
    await page.keyboard.press("Control+z");
    await until("the story's again", async () => (await kin.count()) === 1);
    await agent("board rm pied-t481");
  });

  test("the story counts its tasks done, the task names its story, on the card and in the Detail tab", async () => {
    const [pay, bank, screen] = await agent(
      [
        'board new "Découpe" --format kanban --id decoupe-s323',
        'add story "Payer en ligne" --alias pay',
        'add task "Brancher la banque" --from @pay --lane done',
        'add task "Écran de paiement" --from @pay --lane doing',
      ].join("\n"),
    );
    await page.locator(".board-picker select").selectOption("decoupe-s323");
    await card(screen).waitFor();
    expect(await card(pay).locator(".card-kin").textContent()).toBe("1/2");
    expect(await card(bank).locator(".card-kin").textContent()).toBe(`↳ ${pay}`);

    await card(bank).locator(".card-id").click();
    await page.getByRole("tab", { name: "Detail" }).click();
    const kind = page.locator(".card-panel .card-panel-name + .hint");
    await until(
      "the task names its story",
      async () => (await kind.textContent()) === `Task · splits ${pay} Payer en ligne`,
    );

    // The other task done: the story's count follows, on the card and in the panel.
    await agent(`move ${screen} --lane done`, "decoupe-s323");
    await until(
      "the count follows",
      async () => (await card(pay).locator(".card-kin").textContent()) === "2/2",
    );
    await card(pay).locator(".card-id").click();
    await until("the story counts", async () => (await kind.textContent()) === "Story · 2 of 2 tasks done");
    await shot("62-kin");
    await page.keyboard.press("Escape");
  });

  test("a task's ↳ leads to its story, by a click or by U, its folded column opened (T613)", async () => {
    const [pay, , screen] = await agent(
      [
        'board new "Lien de story" --format kanban --id lien-t613',
        'add story "Payer en ligne" --alias pay --lane todo',
        'add task "Brancher la banque" --from @pay --lane done',
        'add task "Écran de paiement" --from @pay --lane doing',
      ].join("\n"),
    );
    await page.locator(".board-picker select").selectOption("lien-t613");
    await card(screen).waitFor();
    const chosen = async (id: string) =>
      ((await card(id).getAttribute("class")) ?? "").includes("is-selected");
    // The story's column folded: the story is put away.
    await page.locator(".layer-heads .lane-label", { hasText: /^To do$/ }).hover();
    await page.locator('.layer-heads .lane-fold[data-fold="todo"]').click();
    await card(pay).waitFor({ state: "detached" });
    // A click on the task's ↳ chooses the story: its column opens, and it is in sight.
    await card(screen).locator(".card-kin").click();
    await until("the story chosen", () => chosen(pay));
    expect(await card(pay).isVisible()).toBe(true);
    // U on the task does the same, from the keyboard.
    await card(screen).locator(".card-id").click();
    await until("the task chosen", () => chosen(screen));
    await card(screen).focus();
    await page.keyboard.press("u");
    await until("the story chosen again", () => chosen(pay));
    await page.keyboard.press("Escape");
    await agent("board rm lien-t613");
  });

  test("observations chosen together are gathered as one group, and tasks attached to a story; one Z (S327, T456)", async () => {
    const [head, long, agenda] = await agent(
      [
        'board new "Idées" --format retro --id idees-s327',
        'add point "Trop de réunions" --lane went-badly',
        'add point "Réunions trop longues" --lane went-badly',
        'add point "Sans ordre du jour" --lane went-badly',
      ].join("\n"),
    );
    await page.locator(".board-picker select").selectOption("idees-s327");
    const edges = async (board: string) =>
      ((await workspace()).boards.find((b) => b.id === board)?.edges ?? [])
        .map((e) => `${e.src}>${e.dst}`)
        .join();
    const bar = page.locator(".chosen-bar");
    await card(head).click();
    await card(long).click({ modifiers: ["Shift"] });
    await card(agenda).click({ modifiers: ["Shift"] });
    await bar.getByRole("button", { name: `Gather on ${head}` }).click();
    // One group, with no direction (T456): no link is laid, each card carries the group.
    const groups = async () =>
      ((await workspace()).boards.find((b) => b.id === "idees-s327")?.elements ?? [])
        .map((e) => (e as { group?: string }).group ?? "-")
        .join();
    await until("gathered", async () => /^(g\d+),\1,\1$/.test(await groups()));
    expect(await edges("idees-s327")).toBe("");
    await until(
      "the first counts the others",
      async () => (await card(head).locator(".card-kin").textContent()) === "+2",
    );
    // One pile (T458), open while its top is chosen (T459): each card of it under the top, naming it.
    expect(await card(long).locator(".card-kin").textContent()).toBe(`↳ ${head}`);
    await shot("74-gathered");
    // Gathered already: the bar no longer offers it. One Undo lets them all go.
    await until(
      "no longer offered",
      async () => (await bar.getByRole("button", { name: /Gather on/ }).count()) === 0,
    );
    await until("the keyboard stays in the bar", () =>
      page.evaluate(() => document.activeElement?.closest(".chosen-bar") !== null),
    );
    // Z lets them all go at once, as any gesture (T456).
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+z");
    await until("let go by one Z", async () => (await groups()) === "-,-,-");
    // Let go, each card stands on its own again: no pile, no sheet, no top named.
    await until(
      "each on its own again",
      async () =>
        (await card(long).count()) === 1 &&
        (await card(long).locator(".card-kin").count()) === 0 &&
        (await card(head).locator(".card-sheet").count()) === 0,
    );

    // On a kanban, tasks chosen with a story are attached to it, wherever the story is among them.
    const [task, story] = await agent(
      'board new "Attache" --format kanban --id attache-s327\nadd task "Brancher la banque"\nadd story "Payer en ligne"',
    );
    await page.locator(".board-picker select").selectOption("attache-s327");
    await card(task).click();
    await card(story).click({ modifiers: ["Shift"] });
    await bar.getByRole("button", { name: `Attach to ${story}` }).click();
    // Attached, not linked (T455): the task names its story as its parent.
    const parentOf = async (id: string) =>
      (await workspace()).boards.find((b) => b.id === "attache-s327")?.elements.find((e) => e.id === id)
        ?.parent;
    await until("attached", async () => (await parentOf(task)) === story);
    expect(await edges("attache-s327")).toBe("");
    await until(
      "the task names its story",
      async () => (await card(task).locator(".card-kin").textContent()) === `↳ ${story}`,
    );
    // Z takes the attachment back, as any gesture (T455).
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+z");
    await until("let go by Z", async () => (await parentOf(task)) === undefined);
    await card(task).locator(".card-kin").waitFor({ state: "detached" });
    // Attached again from the terminal, the task is let go from its Detail tab: Detach, among its links.
    await agent(`attach ${task} ${story} --board attache-s327`);
    await until("attached again", async () => (await parentOf(task)) === story);
    await card(task).click();
    await page.getByRole("tab", { name: "Detail" }).click();
    const row = page.locator(".card-panel-links li").first();
    await until(
      "its story among its links",
      async () => (await row.textContent())?.includes(`part of ${story}`) === true,
    );
    await row.getByRole("button", { name: "Detach" }).click();
    await until("detached", async () => (await parentOf(task)) === undefined);
    await page.keyboard.press("Escape");
    await page.locator(".board-picker select").selectOption("decoupe-s323");
    await agent("board rm idees-s327");
    await agent("board rm attache-s327");
  });
});

describe("labels on a card, from the page", () => {
  test("a card wears its labels as chips, says them, and the Detail tab adds and takes them off", async () => {
    const [fix, deliver] = await agent(
      [
        'board new "Étiquettes" --format kanban --id etiquettes',
        'add task "Corriger la connexion" --lane todo',
        'add task "Livrer" --lane todo',
      ].join("\n"),
    );
    await agent(`label ${fix} type:bug @bastien\nlabel ${deliver} env:prod`, "etiquettes");
    await page.locator(".board-picker select").selectOption("etiquettes");
    await card(deliver).waitFor();
    // On the card: a chip each, and its name says them.
    // The chip says the value, its colour the key; the name says the label whole.
    expect(await card(fix).locator(".card-labels text").allTextContents()).toEqual(["bug", "@bastien"]);
    expect(await card(fix).getAttribute("aria-label")).toContain("labels type:bug, @bastien");

    await card(fix).click();
    await page.getByRole("tab", { name: "Detail" }).click();
    const chips = page.locator(".card-panel-labels .label-chip");
    await until("the chips in the Detail tab", async () => (await chips.count()) === 2);
    // The project's other labels are offered as it is typed; those it wears are not.
    expect(
      await page
        .locator("#known-labels option")
        .evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value)),
    ).toEqual(["env:prod"]);

    const field = page.locator(".label-field");
    await field.fill("urgent, release:2026.12");
    await field.press("Enter");
    await until(
      "two labels more",
      async () => ((await elementOf("etiquettes", fix))?.labels ?? []).length === 4,
    );
    await until("the field emptied", async () => (await field.inputValue()) === "");

    await page.getByRole("button", { name: "Remove the label @bastien" }).click();
    await until(
      "the assignee taken off",
      async () => !((await elementOf("etiquettes", fix))?.labels ?? []).includes("assignee:bastien"),
    );
    expect((await elementOf("etiquettes", fix))?.labels).toEqual(["type:bug", "urgent", "release:2026.12"]);
    await until("the page took it off too", async () => (await chips.count()) === 3);
    await shot("60-labels");
    await page.keyboard.press("Escape");
  });

  test("a link to a card the filter leaves out steps back with it; one between two cards it keeps stays whole (S118, T701)", async () => {
    const [a, b, c] = await agent(
      [
        'board new "Liens filtrés" --format flow --id filtre-liens',
        'add step "Recevoir"',
        'add step "Trier"',
        'add step "Classer"',
      ].join("\n"),
    );
    await agent(`link ${a} ${b}\nlink ${b} ${c}\nlabel ${a} type:tri\nlabel ${b} type:tri`, "filtre-liens");
    try {
      await page.locator(".board-picker select").selectOption("filtre-liens");
      await card(c).waitFor();
      const link = (src: string, dst: string) => page.locator(`g.conn[data-src="${src}"][data-dst="${dst}"]`);
      const faded = async (src: string, dst: string) =>
        ((await link(src, dst).getAttribute("class")) ?? "").includes("is-filtered-out");
      await link(b, c).waitFor({ state: "attached" });
      expect(await faded(a, b)).toBe(false);
      expect(await faded(b, c)).toBe(false);

      await card(a).locator('.card-chip[data-label="type:tri"]').click();
      await until("the link to the card left out steps back", () => faded(b, c));
      expect(await faded(a, b)).toBe(false);
      // As faint as the card it leads to, though a card chosen lights the links near it.
      const opacity = (g: ReturnType<typeof link>) => g.evaluate((el) => getComputedStyle(el).opacity);
      await until(
        "the card and its link faint",
        async () => (await opacity(link(b, c))) === "0.16" && (await opacity(card(c))) === "0.16",
      );
      expect(await opacity(link(a, b))).toBe("1");
      await shot("88-filtered-links");
      // A link faded has stepped back: no step is offered on it, as on the link kept.
      await link(b, c).dispatchEvent("pointerover");
      expect(await page.locator("g.link-insert").count()).toBe(0);
      await link(a, b).dispatchEvent("pointerover");
      await page.locator("g.link-insert").waitFor({ state: "attached" });

      await page.locator(".filter-bar").getByRole("button", { name: "Show all" }).click();
      await until("the link whole again", async () => !(await faded(b, c)));
    } finally {
      // The filter follows from board to board: never left on for the tests after this one.
      const bar = page.locator(".filter-bar");
      if (await bar.isVisible()) await bar.getByRole("button", { name: "Show all" }).click();
      await agent("board rm filtre-liens").catch(() => undefined);
    }
  });

  test("a chip pressed keeps in view the cards that wear its label, on the card or in the Detail tab (S308)", async () => {
    const [fix, deliver, sort] = await agent(
      [
        'board new "Filtre" --format kanban --id filtre-s308',
        'add task "Corriger la connexion" --lane todo',
        'add task "Livrer" --lane todo',
        'add task "Trier les retours" --lane doing',
      ].join("\n"),
    );
    await agent(
      `label ${fix} type:bug @bastien\nlabel ${deliver} env:prod\nlabel ${sort} type:bug`,
      "filtre-s308",
    );
    try {
      await page.locator(".board-picker select").selectOption("filtre-s308");
      await card(sort).waitFor();
      const faded = async (id: string) =>
        ((await card(id).getAttribute("class")) ?? "").includes("is-filtered-out");
      const bar = page.locator(".filter-bar");
      expect(await bar.isHidden()).toBe(true);

      // On the card: the chip is the filter. The cards without the label step back, none moves.
      const before = await settled(deliver);
      await card(fix).locator('.card-chip[data-label="type:bug"]').click();
      await until("the card without the label steps back", () => faded(deliver));
      expect(await faded(fix)).toBe(false);
      expect(await faded(sort)).toBe(false);
      expect(await settled(deliver)).toEqual(before);
      expect(await bar.textContent()).toContain("Filter");
      expect(await bar.locator(".filter-off").getAttribute("aria-label")).toBe(
        "Take type:bug off the filter",
      );
      expect(await bar.locator(".filter-count").textContent()).toBe("2 of 3 cards");
      await until("the filter is said", async () =>
        ((await page.locator(".spoken").textContent()) ?? "").includes("type:bug: 2 of 3 cards"),
      );
      await shot("61-label-filter");

      // A card carried by its chip is a move: the filter stays as it was.
      const chip = await card(sort).locator('.card-chip[data-label="type:bug"]').boundingBox();
      if (!chip) throw new Error("the chip is drawn");
      await page.mouse.move(chip.x + 4, chip.y + 4);
      await page.mouse.down();
      await page.mouse.move(chip.x + 60, chip.y + 40, { steps: 4 });
      await page.mouse.move(chip.x + 5, chip.y + 5, { steps: 4 });
      await page.mouse.up();
      await settled(sort);
      expect(await faded(deliver)).toBe(true);

      // A label is the same on every board: the filter follows to another, and back.
      await page.locator(".board-picker select").selectOption("etiquettes");
      await until(
        "the filter holds on the other board",
        async () => (await bar.textContent())?.includes("type:bug") === true,
      );
      await page.locator(".board-picker select").selectOption("filtre-s308");
      await until("and back", () => faded(deliver));

      // The bar gives every card back, and the keyboard goes to the board.
      await bar.getByRole("button", { name: "Show all" }).click();
      await until("every card is back", async () => !(await faded(deliver)));
      expect(await bar.isHidden()).toBe(true);
      expect(await page.evaluate(() => document.activeElement?.classList.contains("card"))).toBe(true);

      // In the Detail tab, by the keyboard: @name is "my cards". Pressed again, it lets go.
      await card(fix).locator(".card-id").click();
      await page.getByRole("tab", { name: "Detail" }).click();
      const mine = page.getByRole("button", { name: "Filter by the label @bastien" });
      await mine.focus();
      await page.keyboard.press("Enter");
      await until("only mine stay", async () => (await faded(sort)) && (await faded(deliver)));
      expect(await faded(fix)).toBe(false);
      expect(await bar.locator(".filter-count").textContent()).toBe("1 of 3 cards");
      expect(await mine.getAttribute("aria-pressed")).toBe("true");
      await page.keyboard.press("Enter");
      await until("pressed again, it lets go", async () => !(await faded(sort)));
      await page.keyboard.press("Escape");
    } finally {
      // The filter follows from board to board: never left on for the tests after this one.
      const left = page.locator(".filter-bar");
      if (await left.isVisible()) await left.getByRole("button", { name: "Show all" }).click();
    }
  });

  test("chips pressed one after another: any of one key, one of each key; each taken off from the bar, all by Show all (S120, T702)", async () => {
    const [a, b, c, d] = await agent(
      [
        'board new "Filtres combinés" --format kanban --id filtres-s120',
        'add task "Connexion" --lane todo',
        'add task "Export" --lane todo',
        'add task "Tri" --lane doing',
        'add task "Livrer" --lane doing',
      ].join("\n"),
    );
    await agent(
      `label ${a} type:bug @bastien\nlabel ${b} type:feature @bastien\nlabel ${c} type:bug\nlabel ${d} env:prod`,
      "filtres-s120",
    );
    const bar = page.locator(".filter-bar");
    const faded = async (id: string) =>
      ((await card(id).getAttribute("class")) ?? "").includes("is-filtered-out");
    const kept = async () => {
      const out = await Promise.all([a, b, c, d].map(faded));
      return [a, b, c, d].filter((_, i) => !out[i]).join(" ");
    };
    try {
      await page.locator(".board-picker select").selectOption("filtres-s120");
      await card(d).waitFor();

      // One key, two labels: either keeps a card.
      await card(a).locator('.card-chip[data-label="type:bug"]').click();
      await until("the bugs kept", async () => (await kept()) === `${a} ${c}`);
      await card(b).locator('.card-chip[data-label="type:feature"]').click();
      await until("bugs or features", async () => (await kept()) === `${a} ${b} ${c}`);
      expect(await bar.locator(".filter-count").textContent()).toBe("3 of 4 cards");

      // Another key: one of each. From the Detail tab, by the keyboard.
      await card(a).locator(".card-id").click();
      await page.getByRole("tab", { name: "Detail" }).click();
      const mine = page.getByRole("button", { name: "Filter by the label @bastien" });
      await mine.focus();
      await page.keyboard.press("Enter");
      await until("mine among them", async () => (await kept()) === `${a} ${b}`);
      expect(await mine.getAttribute("aria-pressed")).toBe("true");
      expect(await bar.locator(".filter-off").count()).toBe(3);
      // Named as it reads: @bastien, not assignee:bastien.
      expect(await bar.getByRole("button", { name: "Take @bastien off the filter" }).count()).toBe(1);
      await until("the filter said", async () =>
        ((await page.locator(".spoken").textContent()) ?? "").includes(
          "type:bug or type:feature, and @bastien: 2 of 4 cards",
        ),
      );
      await until(
        "the cards left out at rest",
        async () => (await card(c).evaluate((g) => getComputedStyle(g).opacity)) === "0.16",
      );
      await shot("89-filters-combined");

      // A label taken off from the bar, by the keyboard: the others hold; the keyboard on Show all.
      await bar.getByRole("button", { name: "Take type:feature off the filter" }).focus();
      await page.keyboard.press("Enter");
      await until("bugs of mine", async () => (await kept()) === a);
      expect(await bar.locator(".filter-count").textContent()).toBe("1 of 4 cards");
      await until("the keyboard on Show all", async () =>
        page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.focus === "filter-clear"),
      );

      // Show all: every label off at once, the keyboard back on the board.
      await page.keyboard.press("Enter");
      await until("every card back", async () => (await kept()) === `${a} ${b} ${c} ${d}`);
      expect(await bar.isHidden()).toBe(true);
      expect(await mine.getAttribute("aria-pressed")).toBe("false");
      expect(await page.evaluate(() => document.activeElement?.classList.contains("card"))).toBe(true);
    } finally {
      if (await bar.isVisible()) await bar.getByRole("button", { name: "Show all" }).click();
      await page.keyboard.press("Escape");
      await agent("board rm filtres-s120").catch(() => undefined);
    }
  });

  test("the keyboard stays in the labels: the field after Enter, the next × after one, and each change is said", async () => {
    const [sort] = await agent(
      ['board new "Clavier labels" --format kanban --id labels-t155', 'add task "Trier" --lane todo'].join(
        "\n",
      ),
    );
    await page.locator(".board-picker select").selectOption("labels-t155");
    const onField = () =>
      page.evaluate(() => document.activeElement?.classList.contains("label-field") ?? false);
    // T on a card goes straight to the field that adds a label: the card chosen, its Detail tab opened (S332).
    await card(sort).focus();
    await page.keyboard.press("t");
    await until("the keyboard in the field that adds a label", onField);
    expect(await card(sort).evaluate((g) => g.classList.contains("is-selected"))).toBe(true);
    expect(await page.getByRole("tab", { name: "Detail" }).getAttribute("aria-selected")).toBe("true");
    // Escape empties the field and stays in it; empty, it gives the keyboard back to the card, still chosen.
    await page.keyboard.type("brouillon");
    await page.keyboard.press("Escape");
    expect(await page.locator(".label-field").inputValue()).toBe("");
    expect(await onField()).toBe(true);
    await page.keyboard.press("Escape");
    await until("the keyboard back on the card", async () =>
      page.evaluate((id) => document.activeElement?.getAttribute("data-id") === id, sort),
    );
    expect(await card(sort).evaluate((g) => g.classList.contains("is-selected"))).toBe(true);
    await card(sort).click();
    await page.getByRole("tab", { name: "Detail" }).click();
    const field = page.locator(".label-field");
    await field.fill("alpha, beta, gamma");
    await field.press("Enter");
    await until(
      "three labels",
      async () => ((await elementOf("labels-t155", sort))?.labels ?? []).length === 3,
    );
    await until("the field emptied", async () => (await field.inputValue()) === "");
    const active = () =>
      page.evaluate(() => {
        const a = document.activeElement;
        return a?.classList.contains("label-field")
          ? "field"
          : (a?.getAttribute("aria-label") ?? a?.tagName ?? "");
      });
    await until("the field keeps the keyboard", async () => (await active()) === "field");
    await until("the labels added are said", async () =>
      ((await page.locator(".spoken").textContent()) ?? "").includes("alpha, beta, gamma"),
    );

    await page.getByRole("button", { name: "Remove the label beta" }).click();
    await until(
      "beta taken off",
      async () => !((await elementOf("labels-t155", sort))?.labels ?? []).includes("beta"),
    );
    await until("the keyboard on the next ×", async () => (await active()) === "Remove the label gamma");
    await until("the removal is said", async () =>
      ((await page.locator(".spoken").textContent()) ?? "").includes("beta"),
    );
    await page.keyboard.press("Enter");
    await until(
      "gamma taken off",
      async () => !((await elementOf("labels-t155", sort))?.labels ?? []).includes("gamma"),
    );
    // The last one gone, the keyboard goes back to the one before, then to the field.
    await until("the keyboard on the × left", async () => (await active()) === "Remove the label alpha");
    await page.keyboard.press("Enter");
    await until(
      "no label left",
      async () => ((await elementOf("labels-t155", sort))?.labels ?? []).length === 0,
    );
    await until("the keyboard back in the field", async () => (await active()) === "field");
    await page.keyboard.press("Escape");
  });

  test("a label is renamed in the panel, on every card of every board; one Undo takes it back on the board (S328)", async () => {
    const [fix, also] = await agent(
      'board new "Noms" --format kanban --id noms-ici\nadd task "Corriger" --lane todo\nadd task "Aussi" --lane todo',
    );
    const [far] = await agent(
      'board new "Ailleurs" --format kanban --id noms-loin\nadd task "Loin" --lane todo',
    );
    await agent(`label ${fix} type:bug --board noms-ici\nlabel ${also} type:bug ui --board noms-ici`);
    await agent(`label ${far} type:bug --board noms-loin`);
    const worn = async (board: string, id: string) =>
      (
        (await workspace()).boards.find((b) => b.id === board)?.elements.find((e) => e.id === id)?.labels ??
        []
      ).join();
    await page.locator(".board-picker select").selectOption("noms-ici");
    await card(fix).click();
    await page.getByRole("tab", { name: "Detail" }).click();
    // The dot of the chip opens what is for every card: the colour of the key, and the name of the label.
    await page.locator(".card-panel-labels .label-colour").first().click();
    const field = page.locator(".label-rename-to");
    expect(await field.inputValue()).toBe("type:bug");
    await field.fill("type:issue");
    await field.press("Enter");
    await until(
      "renamed on the three cards of the two boards",
      async () =>
        (await worn("noms-ici", fix)) === "type:issue" &&
        (await worn("noms-ici", also)) === "ui,type:issue" &&
        (await worn("noms-loin", far)) === "type:issue",
    );
    await page.locator(".label-colours").waitFor({ state: "hidden" });
    await until("the chip says the new name", async () =>
      ((await page.locator(".card-panel-labels").textContent()) ?? "").includes("issue"),
    );
    // One Undo on this board takes the name back on its two cards; the other board keeps its own Undo.
    await page.locator("button", { hasText: "Undo" }).first().click();
    await until(
      "back on this board",
      async () =>
        (await worn("noms-ici", fix)) === "type:bug" && (await worn("noms-ici", also)).includes("type:bug"),
    );
    expect(await worn("noms-loin", far)).toBe("type:issue");
    // Renamed to another key, the label has another dot: the keyboard goes to it.
    await page.locator(".card-panel-labels .label-colour").first().click();
    await field.fill("kind:issue");
    await field.press("Enter");
    await until("renamed to another key", async () => (await worn("noms-ici", fix)) === "kind:issue");
    await until("the keyboard on the dot of the new key", () =>
      page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.key === "kind"),
    );
    await page.keyboard.press("Escape");
    await agent("board rm noms-ici");
    await agent("board rm noms-loin");
  });

  test("renamed to another key, the keyboard reaches the new dot however late the panel paints it (T450)", async () => {
    const [late] = await agent(
      'board new "Tard" --format kanban --id noms-tard\nadd task "Tardive" --lane todo',
    );
    await agent(`label ${late} sorte:bug --board noms-tard`);
    await page.locator(".board-picker select").selectOption("noms-tard");
    await card(late).click();
    await page.getByRole("tab", { name: "Detail" }).click();
    await page.locator(".card-panel-labels .label-colour").first().click();
    const field = page.locator(".label-rename-to");
    await field.fill("genre:bug");
    // No frame is drawn for longer than a second after the rename, as on a busy runner.
    await holdFrames();
    await field.press("Enter");
    await until("renamed", async () =>
      ((await workspace()).boards.find((b) => b.id === "noms-tard")?.elements[0]?.labels ?? []).includes(
        "genre:bug",
      ),
    );
    await Bun.sleep(1500);
    await releaseFrames();
    await until("the keyboard on the dot of the new key", () =>
      page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.key === "genre"),
    );
    await page.keyboard.press("Escape");
    await agent("board rm noms-tard");
  });

  test("the colour of a label's key is chosen in the panel, for every card that wears it (S328)", async () => {
    const [fix, feat] = await agent(
      [
        'board new "Couleurs" --format kanban --id couleurs',
        'add task "Corriger" --lane todo',
        'add task "Livrer" --lane todo',
      ].join("\n"),
    );
    await agent(`label ${fix} type:bug --board couleurs\nlabel ${feat} type:feature --board couleurs`);
    await page.locator(".board-picker select").selectOption("couleurs");
    const chipFill = (id: string) =>
      card(id)
        .locator(".card-chip rect")
        .first()
        .evaluate((r) => r.getAttribute("fill"));
    const TEAL = "#D6F2F0";
    expect(await chipFill(fix)).not.toBe(TEAL);
    await card(fix).click();
    await page.getByRole("tab", { name: "Detail" }).click();
    // The dot of a chip opens the eight colours of its key; none is pressed while chance decides.
    const dot = page.getByRole("button", { name: "Colour of the “type” labels" });
    await dot.click();
    const row = page.getByRole("group", { name: "Colour of the “type” labels, on every board" });
    await row.waitFor({ state: "visible" });
    expect(await dot.getAttribute("aria-expanded")).toBe("true");
    // The eight colours and Auto, then what renames the label.
    expect(await row.locator(".label-swatch").count()).toBe(9);
    expect(await row.getByRole("button", { name: "Rename everywhere" }).count()).toBe(1);
    expect(await row.locator('[aria-pressed="true"]').textContent()).toBe("Auto");
    await row.getByRole("button", { name: "teal" }).click();
    // Every card that wears the key takes the colour, the chip in the panel too; the row is put away.
    await until(
      "both cards in teal",
      async () => (await chipFill(fix)) === TEAL && (await chipFill(feat)) === TEAL,
    );
    await row.waitFor({ state: "hidden" });
    expect((await workspace()).colours).toEqual({ type: "teal" });
    await until("the chip of the panel in teal", async () =>
      ((await page.locator(".card-panel-labels .label-chip").first().getAttribute("style")) ?? "").includes(
        TEAL,
      ),
    );
    await until("the keyboard back on the dot", async () =>
      page.evaluate(() => document.activeElement?.classList.contains("label-colour") ?? false),
    );
    // Opened again, the colour chosen is the one pressed; Escape puts the row away and keeps the card chosen.
    await page.keyboard.press("Enter");
    await row.waitFor({ state: "visible" });
    expect(await row.locator('[aria-pressed="true"]').getAttribute("aria-label")).toBe("teal");
    await shot("70-label-colours");
    await page.keyboard.press("Escape");
    await row.waitFor({ state: "hidden" });
    expect(await dot.getAttribute("aria-expanded")).toBe("false");
    expect(await card(fix).evaluate((g) => g.classList.contains("is-selected"))).toBe(true);
    // By the keyboard: C on a chip opens the colours of its key (T339).
    await page.locator(".card-panel-labels .label-chip .label-filter-by").first().focus();
    await page.keyboard.press("c");
    await row.waitFor({ state: "visible" });
    await page.keyboard.press("Escape");
    await row.waitFor({ state: "hidden" });
    // The colours of a key do not follow the reader to a card that does not wear it.
    await agent(`add task "Sans label" --lane todo --board couleurs`);
    await dot.click();
    await row.waitFor({ state: "visible" });
    await page.locator("g.card", { hasText: "Sans label" }).click();
    await row.waitFor({ state: "hidden" });
    await card(fix).click();
    await dot.waitFor();
    expect(await row.isHidden()).toBe(true);
    // Claude chooses from the terminal: the page follows. Auto gives the key back to chance.
    await agent("colour type auto");
    await until("chance again", async () => (await chipFill(fix)) !== TEAL);
  });
});

describe("the card chosen, through a reload", () => {
  test("a reload keeps the card chosen, and the keyboard on it", async () => {
    const [, two] = await agent(
      'board new "Rechargement" --format kanban --id recharge-t160\nadd task "Un" --lane todo\nadd task "Deux" --lane todo',
    );
    await page.locator(".board-picker select").selectOption("recharge-t160");
    await card(two).click();
    await until("chosen", async () =>
      ((await card(two).getAttribute("class")) ?? "").includes("is-selected"),
    );
    await page.reload();
    await until("chosen again after the reload", async () =>
      ((await card(two).getAttribute("class")) ?? "").includes("is-selected"),
    );
    await until("the keyboard on it", async () =>
      page.evaluate((id) => document.activeElement?.getAttribute("data-id") === id, two),
    );
    // Left, it is not chosen again at the next reload.
    await page.keyboard.press("Escape");
    await until("left", async () => !((await card(two).getAttribute("class")) ?? "").includes("is-selected"));
    await page.reload();
    await card(two).waitFor();
    await Bun.sleep(300);
    expect(await page.locator("g.card.is-selected").count()).toBe(0);
  });
});

describe("cards moved to another board, taken back (T442)", () => {
  test("Ctrl+Z on the board they left brings them home and empties the other, in one undo", async () => {
    const [from, to] = ["envoi-t442", "archive-t442"];
    const [one, two] = await agent(`board new "Archive" --format kanban --id ${to}
board new "Envoi" --format kanban --id ${from}
add task "Faite" --lane done
add task "Faite aussi" --lane done`);
    try {
      await page.locator(".board-picker select").selectOption(from);
      await card(one).waitFor();
      // The human's own move, as the bar's "Move to…" sends it.
      const moved = await fetch(`${running.url}/api/commands`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          actor: "human",
          commands: [{ kind: "transfer", board: from, ids: [one, two], to }],
        }),
      });
      expect(moved.ok).toBe(true);
      await card(one).waitFor({ state: "detached" });
      await page.locator(".canvas").click({ position: { x: 5, y: 5 } });
      await page.keyboard.press("Control+z");
      await card(one).waitFor();
      await card(two).waitFor();
      await page.locator(".board-picker select").selectOption(to);
      await until("the archive is empty", async () => (await page.locator(".card").count()) === 0);
    } finally {
      await agent(`board rm ${from}\nboard rm ${to}`);
    }
  });
});

describe("a link to a card", () => {
  test("the address says the card chosen, and a link to a card opens its board on it, centred and lit up", async () => {
    const made = await agent(
      [
        'board new "Lien direct" --format kanban --id lien-t182',
        ...Array.from({ length: 40 }, (_, k) => `add task "Carte ${k + 1}" --lane todo`),
      ].join("\n"),
    );
    await page.locator(".board-picker select").selectOption("lien-t182");
    const [first] = made;
    // Halfway down a long lane.
    const far = made[19] ?? "";
    await card(first).click();
    await until("the address names the card", async () => page.url().endsWith(`#/b/lien-t182/${first}`));
    await page.keyboard.press("Escape");
    await until("and the board alone once it is left", async () => page.url().endsWith("#/b/lien-t182"));

    // Pasted in the address bar: from another board, to a card halfway down a long lane.
    await page.locator(".board-picker select").selectOption({ index: 0 });
    await page.evaluate((id) => {
      location.hash = `#/b/lien-t182/${id}`;
    }, far);
    const chosen = async () => ((await card(far).getAttribute("class")) ?? "").includes("is-selected");
    await until("chosen", chosen);
    expect(await card(far).getAttribute("class")).toContain("is-fresh");
    await until("the keyboard on it", async () =>
      page.evaluate((id) => document.activeElement?.getAttribute("data-id") === id, far),
    );
    // Centred: its middle near the middle of the board's frame.
    const [frame, box] = [await page.locator(".canvas").boundingBox(), await card(far).boundingBox()];
    if (!frame || !box) throw new Error("drawn");
    expect(Math.abs(box.y + box.height / 2 - (frame.y + frame.height / 2))).toBeLessThan(frame.height / 4);
    await page.keyboard.press("Escape");
  });

  test("a link to a card followed while a repaint is pending still chooses it (T434)", async () => {
    const BOARD = "lien-t434";
    const [one, two] = await agent(`board new "Deux cartes" --format event-storming --id ${BOARD}
add event "Une" --col 1
add event "Deux" --col 2`);
    try {
      await page.evaluate((h) => (location.hash = h), `#/b/${BOARD}/${one}`);
      await until("the first chosen", async () => page.url().endsWith(`#/b/${BOARD}/${one}`));
      // The address names the other card, and a repaint asked before (Escape) runs before its
      // hashchange comes, as a frame may on a slow runner: it must not write the address back.
      await page.evaluate(async (h) => {
        history.replaceState(null, "", h);
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      }, `#/b/${BOARD}/${two}`);
      await until("the second chosen", async () =>
        ((await card(two).getAttribute("class")) ?? "").includes("is-selected"),
      );
      expect(page.url()).toEndWith(`#/b/${BOARD}/${two}`);
    } finally {
      await page.keyboard.press("Escape");
      await agent(`board rm ${BOARD}`);
      await leftBoard(BOARD);
    }
  });
});

describe("the keys sheet at 1440 by 900 (T318)", () => {
  test("a kanban's and a story map's hold without a scroll, in English and in French", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const sheet = page.locator("dialog.keys");
    const holds = async (what: string) => {
      await page.locator("body").press("?");
      await sheet.waitFor();
      const over = await sheet.evaluate((d) => d.scrollHeight - d.clientHeight);
      await shot(`t318-${what}`);
      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "hidden" });
      expect({ what, over }).toEqual({ what, over: 0 });
    };
    const show = async (board: string) => {
      await page.locator(".board-picker select").selectOption(board);
      await page.locator("g.card").first().waitFor();
    };
    await agent('board new "Kb" --format kanban --id keys-kb\nadd story "Un" --lane todo');
    await agent(
      'board new "Sm" --format story-map --id keys-sm\nslice add "Lot 1"\nadd activity "A" --col 1\nadd story "S" --col 1 --lane lane-1',
    );
    try {
      await show("keys-kb");
      await holds("kanban-en");
      await show("keys-sm");
      await holds("storymap-en");
      await page.locator("select.language").selectOption("fr");
      await page.waitForFunction(() => document.documentElement.lang === "fr");
      await show("keys-sm");
      await holds("storymap-fr");
      await show("keys-kb");
      await holds("kanban-fr");
    } finally {
      await page.locator("select.language").selectOption("en");
      await page.waitForFunction(() => document.documentElement.lang === "en");
      await agent("board rm keys-kb\nboard rm keys-sm");
      await leftBoard("keys-sm");
    }
  });
});

describe("a story added in a version of a story map (T677)", () => {
  test("a double click in a version's empty cell writes the story there, not in To sort", async () => {
    const BOARD = "versions-t677";
    // The ids made, `board new` aside: two versions, the activity, then Taper in column 1 and Trier in column 2.
    const [, , , , step, named] = await agent(
      `board new "Versions" --format story-map --id ${BOARD}\nslice add "Lot 1"\nslice add "Lot 2"\nadd activity "Chercher" --col 1\nadd step "Taper" --col 1\nadd step "Trier" --col 2\nadd story "Par nom" --col 1 --lane lane-1\nadd story "Par date" --col 1 --lane lane-2`,
    );
    try {
      await page.locator(".board-picker select").selectOption(BOARD);
      await card(step).waitFor();
      // Between the heads of the two versions: the first one's cells.
      const head = (lane: string) => page.locator(`.lane-fold[data-fold="${lane}"]`).boundingBox();
      const [top, foot, column] = await Promise.all([head("lane-1"), head("lane-2"), settled(step)]);
      if (!top || !foot) throw new Error("no version heads");
      // In the dark theme, its words read on the editor's ground.
      await page.emulateMedia({ colorScheme: "dark" });
      try {
        await page.mouse.dblclick(column.x + column.width / 2, (top.y + foot.y) / 2);
        const editor = page.locator("textarea.card-editor");
        await editor.waitFor({ state: "visible" });
        // Its words against its ground: a contrast of 4.5 at least.
        const contrast = await editor.evaluate((el) => {
          const lum = (css: string) => {
            const [r, g, b] = (css.match(/[\d.]+/g) ?? []).map(Number).map((c) => {
              const v = c / 255;
              return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
            });
            return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
          };
          const [a, b] = [lum(getComputedStyle(el).color), lum(getComputedStyle(el).backgroundColor)];
          return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        });
        expect(contrast).toBeGreaterThanOrEqual(4.5);
        await typeInEditor("Par prix");
      } finally {
        await page.emulateMedia({ colorScheme: "light" });
      }
      const made = async () =>
        (await workspace()).boards.find((b) => b.id === BOARD)?.elements.find((e) => e.label === "Par prix");
      await until("the story written", async () => (await made()) !== undefined);
      expect((await made())?.lane).toBe("lane-1");
      expect((await made())?.col).toBe((await elementOf(BOARD, step))?.col);
      // A card of its own: the story already there is as it was.
      expect((await elementOf(BOARD, named))?.label).toBe("Par nom");
    } finally {
      await agent(`board rm ${BOARD}`);
    }
  });
});

describe("a version of a story map renamed by a double click (T678)", () => {
  test("a double click on a version's name opens it to writing; Enter names it", async () => {
    const BOARD = "versions-t678";
    // The ids made, `board new` aside: the version, the activity, the story.
    const [version, , story] = await agent(
      `board new "Versions" --format story-map --id ${BOARD}\nslice add "Lot 1"\nadd activity "Chercher" --col 1\nadd story "Par nom" --col 1 --lane lane-1`,
    );
    try {
      await page.locator(".board-picker select").selectOption(BOARD);
      await card(story).waitFor();
      const name = page.locator(".heads-rows .slice-label", { hasText: "Lot 1" });
      // Held by the pointer, the name is :active: the board does not scroll it from under a double click.
      const box = await name.boundingBox();
      if (!box) throw new Error("no version name");
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      expect(await name.evaluate((el) => el.matches(":active"))).toBe(true);
      await page.mouse.up();
      await name.dblclick();
      const editor = page.locator("textarea.card-editor");
      await editor.waitFor({ state: "visible" });
      await editor.fill("Version 1");
      await editor.press("Enter");
      await until(
        "the version renamed",
        async () =>
          ((await workspace()).boards.find((b) => b.id === BOARD)?.lanes[version ?? ""] ?? "") ===
          "Version 1",
      );
      // Folded, a click on its name opens it, as on the rest of its strip.
      const fold = page.locator(`.lane-fold[data-fold="${version}"]`);
      await fold.click();
      await card(story).waitFor({ state: "detached" });
      await page.locator(".heads-rows .slice-label", { hasText: "Version 1" }).click();
      await card(story).waitFor();
    } finally {
      await agent(`board rm ${BOARD}`);
    }
  });
});

describe("a version of a story map dragged by its name (S501, T679)", () => {
  test("dropped over another version it goes before it, one Undo takes it back; under To sort, it stops above it", async () => {
    const BOARD = "versions-t679";
    // The ids made, `board new` aside: two versions, the activity, a story in each.
    const [, , , story] = await agent(
      `board new "Versions" --format story-map --id ${BOARD}\nslice add "Lot 1"\nslice add "Lot 2"\nadd activity "Chercher" --col 1\nadd story "Par nom" --col 1 --lane lane-1\nadd story "Par date" --col 1 --lane lane-2`,
    );
    const order = async () => {
      const board = (await workspace()).boards.find((b) => b.id === BOARD);
      // To sort is named by the page only: the model keeps its id.
      return (board?.laneOrder ?? []).map((id) => board?.lanes[id] ?? id).join();
    };
    const name = (text: string) => page.locator(".heads-rows .slice-label", { hasText: text });
    const drag = async (from: string, toY: (box: { y: number; height: number }) => number, onto: string) => {
      const [held, there] = [await name(from).boundingBox(), await name(onto).boundingBox()];
      if (!held || !there) throw new Error("no version name");
      await page.mouse.move(held.x + held.width / 2, held.y + held.height / 2);
      await page.mouse.down();
      await page.mouse.move(held.x + held.width / 2, toY(there), { steps: 8 });
      await page.mouse.up();
    };
    try {
      await page.locator(".board-picker select").selectOption(BOARD);
      await card(story).waitFor();
      expect(await order()).toBe("Lot 1,Lot 2,to-sort");
      // On the top half of Lot 1: Lot 2 goes before it.
      await drag("Lot 2", (b) => b.y + 2, "Lot 1");
      await until("Lot 2 above Lot 1", async () => (await order()) === "Lot 2,Lot 1,to-sort");
      await page.locator(".undo button").first().click();
      await until("one Undo takes it back", async () => (await order()) === "Lot 1,Lot 2,to-sort");
      // And the page draws it so, before the next drag reads where the names are.
      await until("Lot 1 drawn above Lot 2", async () => {
        const [a, b] = [await name("Lot 1").boundingBox(), await name("Lot 2").boundingBox()];
        return a !== null && b !== null && a.y < b.y;
      });
      // Under To sort: To sort stays last.
      await drag("Lot 1", (b) => b.y + 80, "To sort");
      await until("Lot 1 above To sort", async () => (await order()) === "Lot 2,Lot 1,to-sort");
      // Pressed, then let go off the board: back over it, nothing is held, and a click moves no version.
      const pressed = await name("Lot 2").boundingBox();
      if (!pressed) throw new Error("no version name");
      const [cx, cy] = [pressed.x + pressed.width / 2, pressed.y + pressed.height / 2];
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(2, cy, { steps: 4 });
      await page.mouse.up();
      await page.mouse.move(cx + 200, cy + 90, { steps: 6 });
      await page.mouse.click(cx + 200, cy + 90);
      await Bun.sleep(300);
      expect(await order()).toBe("Lot 2,Lot 1,to-sort");
    } finally {
      await agent(`board rm ${BOARD}`);
    }
  });
});

describe("a lane of a story map, folded and chosen (T400)", () => {
  test("its chevron folds it into a strip, H then Z too; H then A chooses its stories, C then A the activity's", async () => {
    const BOARD = "couloirs-t400";
    const [, , , early, late, later] = await agent(
      `board new "Couloirs" --format story-map --id ${BOARD}\nslice add "Lot 1"\nadd activity "Chercher" --col 1\nadd step "Taper" --col 1\nadd story "Par nom" --col 1 --lane lane-1\nadd story "Par prix" --col 1\nadd story "Par date" --col 1 --lane lane-1`,
    );
    try {
      await page.locator(".board-picker select").selectOption(BOARD);
      await card(early).waitFor();
      const fold = page.locator('.lane-fold[data-fold="lane-1"]');
      const strip = page.locator('.band-slice.is-folded rect.lane-bg[data-fold="lane-1"]');
      const box = await fold.boundingBox();
      if (!box) throw new Error("no chevron");
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await strip.waitFor();
      await card(early).waitFor({ state: "detached" });
      expect(await card(late).isVisible()).toBe(true);
      await shot("t400-lane-folded");
      await strip.click();
      await card(early).waitFor();

      // H then Z on a story folds its lane; the board did not change.
      await card(later).focus();
      await page.keyboard.press("h");
      await page.keyboard.press("z");
      await strip.waitFor();
      await strip.click();
      await card(early).waitFor();

      // H then A: the lane's stories; C then A: the activity's, every lane.
      const bar = page.locator(".chosen-bar");
      await card(early).focus();
      await page.keyboard.press("h");
      await page.keyboard.press("a");
      await until("the lane's stories chosen", async () =>
        ((await bar.textContent()) ?? "").includes("2 cards chosen"),
      );
      await page.keyboard.press("Escape");
      await card(early).focus();
      await page.keyboard.press("c");
      await page.keyboard.press("a");
      await until("the activity's stories chosen", async () =>
        ((await bar.textContent()) ?? "").includes("3 cards chosen"),
      );
      await page.keyboard.press("Escape");
    } finally {
      await agent(`board rm ${BOARD}`);
      await leftBoard(BOARD);
    }
  });
});

describe("a companion on older code (T430)", () => {
  test("the page says so once a run, with the command to renew it, until dismissed", async () => {
    const said = (presence: Record<string, unknown>) =>
      page.evaluate(
        (detail) => window.dispatchEvent(new CustomEvent("sideco:presence", { detail })),
        presence,
      );
    const bar = page.locator(".stale-bar");
    const started = new Date(2026, 11, 4, 9, 5).toISOString();
    await said({ listening: 0, run: "t430-a", build: "b", stale: true, started });
    await bar.waitFor();
    // At the hour of the reader's own clock, whatever the zone.
    expect(await bar.textContent()).toMatch(/^The companion runs older code \(started at \d\d:05\)/);
    expect(await bar.locator("code").textContent()).toBe("sideco stop && sideco url");
    await shot("t430-stale-bar");
    await bar.getByRole("button", { name: "Dismiss" }).click();
    expect(await bar.isHidden()).toBe(true);
    // The same run says it again at each keepalive: the notice stays dismissed.
    await said({ listening: 0, run: "t430-a", build: "b", stale: true, started });
    await page.waitForTimeout(100);
    expect(await bar.isHidden()).toBe(true);
    // Another run, still on older code: told again.
    await said({ listening: 0, run: "t430-b", build: "b", stale: true, started });
    await bar.waitFor();
    await bar.getByRole("button", { name: "Dismiss" }).click();
  });
});

describe("a link to a note (T406)", () => {
  test("a note cited by #N in a detail leads to its discussion (T432)", async () => {
    const BOARD = "note-t432";
    const [event, open] = await agent(
      `board new "Citées" --format event-storming --id ${BOARD}
add event "Payée" --col 1 --alias p
note "Qui paie ?" --on @p`,
    );
    await agent(`detail ${event} "Voir #${open}." --board ${BOARD}`);
    try {
      await page.evaluate((h) => (location.hash = h), `#/b/${BOARD}`);
      await card(event).click();
      await page.locator("#tab-detail").click();
      const link = page.locator(".card-panel .card-panel-detail a.card-link");
      await link.waitFor();
      expect(await link.textContent()).toBe(`#${open}`);
      expect(await link.getAttribute("href")).toBe(`#/b/${BOARD}/${open}`);
      await link.click();
      await page.locator(`#thread-${open}`).waitFor();
      await until(
        "the Notes tab open",
        async () => (await page.locator("#tab-notes").getAttribute("aria-selected")) === "true",
      );
    } finally {
      await page.locator("#tab-session").click();
      await agent(`board rm ${BOARD}`);
      await leftBoard(BOARD);
    }
  });

  test("a link to a note followed while a repaint is pending still opens it (T434)", async () => {
    const BOARD = "note-t434";
    const [, closed] = await agent(
      `board new "Closes" --format event-storming --id ${BOARD}
add event "Payée" --col 1 --alias p
note "Et le stock ?"`,
    );
    await agent(`resolve ${closed} --board ${BOARD}`);
    try {
      await page.evaluate((h) => (location.hash = h), `#/b/${BOARD}`);
      await page.locator(`[data-resolved="${closed}"]`).waitFor({ state: "attached" });
      // The address names the note, and a repaint asked before (Escape) runs before its hashchange
      // comes, as a frame may on a slow runner (T434): the address is set without the event, the
      // frames pass, then the event comes.
      await page.evaluate(async (h) => {
        history.replaceState(null, "", h);
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      }, `#/b/${BOARD}/${closed}`);
      await until("the closed list open", async () =>
        page.evaluate(
          () => (document.querySelector("details.resolved") as HTMLDetailsElement | null)?.open === true,
        ),
      );
    } finally {
      await page.locator("#tab-session").click();
      await agent(`board rm ${BOARD}`);
      await leftBoard(BOARD);
    }
  });

  test("opens the Notes tab on its discussion, its card chosen; a closed one in the closed list; one gone is said", async () => {
    const BOARD = "note-t406";
    const [event, open, reply, closed] = await agent(
      `board new "Notes" --format event-storming --id ${BOARD}
add event "Payée" --col 1 --alias p
note "Qui paie ?" --on @p --alias q
reply @q "Le client"
note "Et le stock ?"`,
    );
    await agent(`resolve ${closed} --board ${BOARD}`);
    try {
      await page.locator(".board-picker select").selectOption({ index: 0 });
      const go = (hash: string) => page.evaluate((h) => (location.hash = h), hash);

      // A reply leads to the discussion it answers, on its card.
      await go(`#/b/${BOARD}/${reply}`);
      const thread = page.locator(`#thread-${open}`);
      await thread.waitFor();
      await until(
        "the Notes tab open",
        async () => (await page.locator("#tab-notes").getAttribute("aria-selected")) === "true",
      );
      await until("its card chosen", async () =>
        ((await card(event).getAttribute("class")) ?? "").includes("is-selected"),
      );
      expect(await thread.isVisible()).toBe(true);

      // A closed discussion opens too, in the closed list, once the page knows it closed.
      await page.keyboard.press("Escape");
      await page.locator(`[data-resolved="${closed}"]`).waitFor({ state: "attached" });
      await go(`#/b/${BOARD}/${closed}`);
      await until("the closed list open", async () =>
        page.evaluate(
          () => (document.querySelector("details.resolved") as HTMLDetailsElement | null)?.open === true,
        ),
      );
      await page.locator(`[data-resolved="${closed}"]`).waitFor();

      // A note not there: the board, and the word that it is gone.
      await go(`#/b/${BOARD}/N999`);
      await page.locator(".toast", { hasText: "N999 is no longer on this board" }).waitFor();
    } finally {
      // The tab given back: a card chosen later opens its detail, as it would have.
      await page.locator("#tab-session").click();
      await agent(`board rm ${BOARD}`);
      await leftBoard(BOARD);
    }
  });
});

describe("search across the boards, from the page", () => {
  const focused = () => page.evaluate(() => document.activeElement?.getAttribute("data-id") ?? null);

  test("Ctrl+K lists the cards found on every board as words are typed, and Enter goes to one elsewhere", async () => {
    const [read, pay] = await agent(
      [
        'board new "Recherche ici" --format kanban --id cherche-ici',
        'add task "Relire la note quetzal" --lane todo',
        'board new "Recherche ailleurs" --format kanban --id cherche-ailleurs',
        'add task "Payer la note quetzal du traiteur" --lane todo',
        'add task "Réserver la salle" --lane todo --alias salle',
        'detail @salle "Après la note quetzal."',
      ].join("\n"),
    );
    await page.locator(".board-picker select").selectOption("cherche-ici");
    await card(read).waitFor();
    await page.locator(".canvas").click({ position: { x: 4, y: 4 } });
    const boardTop = async () => (await card(read).boundingBox())?.y;
    const before = await boardTop();
    await page.keyboard.press("Control+k");
    const field = page.getByRole("combobox", { name: "Find a card" });
    await field.waitFor({ state: "visible" });
    // The bar lies over the board: the cards stay where they were.
    expect(await boardTop()).toBe(before);
    await field.fill("QUETZAL");
    const options = page.getByRole("listbox", { name: "Find a card" }).getByRole("option");
    await until("three cards, on two boards", async () => (await options.count()) === 3);
    // The board shown first, its own card pointed; the others say their board, and where the words were.
    const texts = await options.allTextContents();
    expect(texts[0]).toContain("Relire la note quetzal");
    expect(texts[1]).toBe(`${pay} Payer la note quetzal du traiteur Recherche ailleurs`);
    expect(texts[2]).toContain("Après la note quetzal.");
    // The words asked are marked where they were found, as written there.
    expect(await options.first().locator("mark").allTextContents()).toEqual(["quetzal"]);
    expect(await card(read).getAttribute("class")).toContain("is-pointed");
    expect(await options.first().getAttribute("aria-selected")).toBe("true");

    await field.press("ArrowDown");
    expect(await field.getAttribute("aria-activedescendant")).toBe(await options.nth(1).getAttribute("id"));
    expect(await page.locator(".find-count").textContent()).toMatch(new RegExp(`^2 / 3 · ${pay} Payer`));
    await shot("61-find");
    await field.press("Enter");
    // Another board: the page goes there, and the keyboard lands on the card.
    // The card's own address: the board, then the card.
    await until("on the other board", async () => page.url().endsWith(`#/b/cherche-ailleurs/${pay}`));
    await page.locator(".find-bar").waitFor({ state: "hidden" });
    await until("the card has the keyboard", async () => (await focused()) === pay);
    expect(await card(pay).textContent()).toContain("Payer");
  });
});

describe("a diagram placed by hand (S344)", () => {
  test("a card of a flow dragged stays where it is let go; the others keep their place, and Claude is told", async () => {
    const [decision, ship, order] = await agent(
      'board new "À la main" --format flow --id main-s344\nadd decision "En stock ?" --alias d\nadd step "Expédier" --from @d\nadd step "Commander"',
    );
    await page.locator(".board-picker select").selectOption("main-s344");
    await card(order).waitFor();
    const before = {
      decision: await settled(decision),
      ship: await settled(ship),
      order: await settled(order),
    };
    const from = await centre(order);
    await dragTo(order, from.x + 240, from.y + 40);
    await until(
      "the board is placed by hand",
      async () => (await elementOf("main-s344", order))?.at !== undefined,
    );
    const after = await settled(order);
    expect(Math.abs(after.x - (before.order.x + 240))).toBeLessThan(3);
    expect(Math.abs(after.y - (before.order.y + 40))).toBeLessThan(3);
    expect(await settled(decision)).toEqual(before.decision);
    expect(await settled(ship)).toEqual(before.ship);
    const told = await pending();
    expect(told).toContain("~ cards placed by hand");
    expect(told).toContain(`→ ${order} placed at`);
    expect(told).not.toContain(`→ ${ship} placed`);
  });

  test("the Snap switch of the palette sets a flow by hand, where it stands, and gives it back to its links", async () => {
    const [, ship] = await agent(
      'board new "Switch" --format flow --id snap-s344\nadd decision "En stock ?" --alias d\nadd step "Expédier" --from @d',
    );
    await page.locator(".board-picker select").selectOption("snap-s344");
    await card(ship).waitFor();
    const snap = page.locator(".palette button.snap");
    expect(await snap.getAttribute("aria-pressed")).toBe("false");
    const before = await settled(ship);
    await snap.click();
    const snapped = async () => (await workspace()).boards.find((b) => b.id === "snap-s344")?.byHand === true;
    await until("the flow is Snap", snapped);
    await until("the switch says so", async () => (await snap.getAttribute("aria-pressed")) === "true");
    expect(await settled(ship)).toEqual(before);
    await snap.click();
    await until("the flow is placed by its links again", async () => !(await snapped()));
  });
});

describe("a card chosen stays in sight", () => {
  test("in a narrow window, the panel unfolding for a card leaves that card on screen", async () => {
    const cols = [1, 2, 3, 4, 5, 6, 7].map((n) => `add activity "Activité ${n}" --col ${n}`);
    await agent(
      ['board new "Large" --format story-map --id large-t154', ...cols, 'add story "Au bout" --col 7'].join(
        "\n",
      ),
    );
    await page.locator(".board-picker select").selectOption("large-t154");
    await page.setViewportSize({ width: 1024, height: 800 });
    const folded = () => page.locator(".work").evaluate((w) => w.classList.contains("fold-right"));
    try {
      const both = () =>
        page
          .locator(".work")
          .evaluate((w) => w.classList.contains("fold-right") && w.classList.contains("fold-left"));
      await until("the narrow window folds both panels", both);
      // The panels' width moves for 200 ms.
      await Bun.sleep(300);
      const last = page.locator("g.card", { hasText: "Au bout" });
      // The card at the right edge of what is seen: the panel unfolding takes that edge away.
      await last.evaluate((g) => {
        const scroll = g.closest(".canvas-scroll") as HTMLElement;
        scroll.scrollLeft += g.getBoundingClientRect().right - scroll.getBoundingClientRect().right + 8;
      });
      await last.click();
      await until("the panel unfolds for the card", async () => !(await folded()));
      const inSight = () =>
        last.evaluate((g) => {
          const card = g.getBoundingClientRect();
          const seen = (g.closest(".canvas-scroll") as HTMLElement).getBoundingClientRect();
          return (
            card.left >= seen.left &&
            card.right <= seen.right &&
            card.top >= seen.top &&
            card.bottom <= seen.bottom
          );
        });
      await until("the card chosen is on screen", inSight);
      await page.keyboard.press("Escape");
      await until("folded back once the card is left", folded);
    } finally {
      await page.setViewportSize({ width: 1440, height: 900 });
    }
  });
});

describe("look", () => {
  test("dark scheme and a narrow window keep the board usable", async () => {
    await page.emulateMedia({ colorScheme: "dark" });
    await shot("10-dark");
    await page.emulateMedia({ colorScheme: "light" });
    await page.setViewportSize({ width: 900, height: 700 });
    // A narrow window folds both panels into rails: the board keeps the room.
    await until("both panels are folded", async () =>
      page
        .locator(".work")
        .evaluate((w) => w.classList.contains("fold-left") && w.classList.contains("fold-right")),
    );
    await until(
      "the right panel is a rail",
      async () => Math.round((await page.locator(".right").boundingBox())?.width ?? 0) <= 44,
    );
    expect(await page.locator(".pass button").isVisible()).toBe(true);
    // The header gives way inside: the board title shrinks, the words on the buttons stay whole.
    const header = await page.evaluate(() => {
      const box = (selector: string): DOMRect | undefined =>
        document.querySelector(selector)?.getBoundingClientRect();
      return {
        fits: (box(".top .language")?.right ?? Number.NaN) <= window.innerWidth,
        // With the session panel hidden, the status must still be read whole.
        status: ((text) => (text ? text.scrollWidth <= text.clientWidth : false))(
          document.querySelector(".status-text"),
        ),
        // A button whose words wrapped would be two lines tall.
        oneLine: (box(".undo button")?.height ?? Number.NaN) < 36,
      };
    });
    expect(header).toEqual({ fits: true, status: true, oneLine: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // The page is one screen: the hand-over bar stays whole and in view, nothing scrolls but the regions.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    const fit = await page.evaluate(() => {
      const bottom = (selector: string): number =>
        Math.round(document.querySelector(selector)?.getBoundingClientRect().bottom ?? Number.NaN);
      return {
        page: document.documentElement.scrollHeight <= window.innerHeight,
        bar: bottom(".bottom") <= window.innerHeight,
        button: bottom(".pass button") <= window.innerHeight,
        top: Math.round(document.querySelector(".top")?.getBoundingClientRect().top ?? Number.NaN),
      };
    });
    expect(fit).toEqual({ page: true, bar: true, button: true, top: 0 });
    await shot("11-narrow");
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  test("nothing went wrong in the page along the way", () => {
    expect(problems).toEqual([]);
  });
});

describe("what a stranger writes stays words (T544)", () => {
  test("markup and quotes in a title are shown as typed, and the page ran its own script alone", async () => {
    const typed = "<img src=x onerror=window.pwned=1> & 'quoted'";
    try {
      const [id] = await agent(
        `board new "Balises" --format kanban --id balises\nadd task "${typed}" --lane todo`,
      );
      await page.goto(`${running.url}/#/b/balises`);
      await card(id ?? "T1").waitFor();
      // The card cuts the title into lines: its words, without the spaces between them.
      const bare = (words: string | null) => (words ?? "").replace(/\s/g, "");
      expect(bare(await card(id ?? "T1").textContent())).toContain(bare(typed));
      expect(await page.locator("g.card img").count()).toBe(0);
      expect(await page.evaluate(() => (window as unknown as { pwned?: number }).pwned)).toBeUndefined();
      const answer = await fetch(`${running.url}/`);
      expect(answer.headers.get("content-security-policy")).toContain("script-src 'sha256-");
      // A script the policy refused says so in the console, along the whole run.
      expect(problems.filter((problem) => /Content Security Policy/i.test(problem))).toEqual([]);
    } finally {
      await agent("board rm balises");
    }
  });
});

// Last, for its long board would slow every test after it.
describe("a long journal", () => {
  test("a reload shows the board once, whole: never a board half replayed", async () => {
    // Long enough that its replay spans several frames: a batch holds 500 commands at most.
    await agent(`board new "Long" --format kanban --id long`);
    for (let batch = 0; batch < 3; batch++)
      await agent(
        Array.from({ length: 500 }, (_, i) => `add task "Carte ${batch * 500 + i}" --lane todo`).join("\n"),
        "long",
      );
    await page.goto(`${running.url}/#/b/long`);
    // A column scrolls alone (S306): it draws the cards that fit, and its heading counts them all.
    const counted = async () => Number((await page.locator(".lane-count").first().textContent()) ?? 0);
    await until("the long board is drawn", async () => (await counted()) === 1500);
    expect(await page.locator("g.card").count()).toBeGreaterThan(2);
    // Counts the cards at every frame of the next load; only a page that asks for it is watched.
    await page.evaluate(() => sessionStorage.setItem("sideco.watch-paint", "1"));
    await page.addInitScript(() => {
      if (sessionStorage.getItem("sideco.watch-paint") !== "1") return;
      const seen: number[] = [];
      (window as unknown as { cardCounts: number[] }).cardCounts = seen;
      const look = (): void => {
        const n = Number(document.querySelector(".lane-count")?.textContent ?? 0);
        if (n !== seen.at(-1)) seen.push(n);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.reload();
    await until("every card is back", async () => (await counted()) === 1500);
    const watched = () => page.evaluate(() => (window as unknown as { cardCounts: number[] }).cardCounts);
    // The watch looks once a frame: it has seen the board a frame after the board is there.
    await until("the watch has seen it", async () => (await watched()).includes(1500));
    const counts = await watched();
    await page.evaluate(() => sessionStorage.removeItem("sideco.watch-paint"));
    expect(counts.filter((n) => n > 0)).toEqual([1500]);
    await agent("board rm long");
  });

  test("a page opens on the board as it stands, and fetches the journal's past only to travel back", async () => {
    await agent(`board new "Ancien" --format kanban --id ancien`);
    const [named] = await agent(`add task "Premier nom" --lane todo`, "ancien");
    await agent(`rename ${named} "Nom d'aujourd'hui"`, "ancien");
    // Pushes the board's start out of the events a page opens with.
    await agent(`board new "Remplissage" --format kanban --id remplissage`);
    for (let batch = 0; batch < 2; batch++)
      await agent(
        Array.from({ length: 400 }, (_, i) => `add task "R${batch}-${i}" --lane todo`).join("\n"),
        "remplissage",
      );
    await agent("board rm remplissage");

    const asked: string[] = [];
    const watch = (request: { url(): string }): void => {
      if (request.url().includes("/api/history")) asked.push(request.url());
    };
    page.on("request", watch);
    await page.goto(`${running.url}/#/b/ancien`);
    await page.locator("g.card", { hasText: "Nom d'aujourd'hui" }).waitFor();
    // Live on, as before: what happens next is drawn.
    await agent(`rename ${named} "Nom de ce soir"`, "ancien");
    await page.locator("g.card", { hasText: "Nom de ce soir" }).waitFor();
    expect(asked).toEqual([]);

    await openHistory();
    await page.locator(".history-list .moment", { hasText: `Claude adds ${named} ` }).click();
    await page.locator(".banner").waitFor({ state: "visible" });
    await page.locator("g.card", { hasText: "Premier nom" }).waitFor();
    expect(asked).toHaveLength(1);
    page.off("request", watch);
    await page.locator(".banner button").click();
    await page.locator(".banner").waitFor({ state: "hidden" });
    await agent("board rm ancien");
  });

  test("opening the history does not change the count of unread changes when no session has read yet (T295)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sideco-t295-"));
    const fresh = await start(dataDir(dir), 0);
    const post = (actor: "human" | "agent", script: string, board?: string) =>
      fetch(`${fresh.url}/api/commands`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ actor, commands: parseBatch(script, board) }),
      });
    const tab = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    try {
      await post("agent", `board new "Compteur" --format kanban --id compteur`);
      await post(
        "human",
        `add task "H1" --lane todo\nadd task "H2" --lane todo\nadd task "H3" --lane todo`,
        "compteur",
      );
      for (let batch = 0; batch < 2; batch++)
        await post(
          "agent",
          Array.from({ length: 300 }, (_, i) => `add task "A${batch}-${i}" --lane todo`).join("\n"),
          "compteur",
        );
      await post("human", `add task "H4" --lane todo`, "compteur");

      await tab.goto(`${fresh.url}/#/b/compteur`);
      await tab.locator(".pending").waitFor();
      await until("unread count settles", async () => {
        const text = (await tab.locator(".pending").textContent()) ?? "";
        return text.includes("change");
      });
      const before = (await tab.locator(".pending").textContent()) ?? "";
      expect(before).toMatch(/^4 changes not read yet/);

      await tab.locator("#tab-history").click();
      await tab.locator(".history-list .moment").nth(1).click();
      await tab.locator(".banner").waitFor({ state: "visible" });
      await tab.locator(".banner button").click();
      await tab.locator(".banner").waitFor({ state: "hidden" });
      expect(await tab.locator(".pending").textContent()).toBe(before);
    } finally {
      await tab.close();
      await fresh.stop();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("one page for every project (T313)", () => {
  test("a card link written before the spaces finds its project, and the page offers the others", async () => {
    const other = initRoot(realpathSync(mkdtempSync(join(tmpdir(), "sideco-t313-"))));
    const otherId = workspaces()[other] ?? "";
    const created = await fetch(`${running.base}/w/${otherId}/api/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        actor: "agent",
        commands: [{ kind: "create-board", board: "ailleurs-t313", title: "Ailleurs", format: "kanban" }],
      }),
    });
    expect(created.status).toBe(200);
    const tab = await browser.newPage();
    try {
      await tab.goto(`${running.base}/#/b/ailleurs-t313`);
      await tab.waitForURL(`**/w/${otherId}/#/b/ailleurs-t313`);
      const picker = tab.locator("select.space-picker");
      await picker.waitFor();
      expect(await picker.inputValue()).toBe(otherId);
      await picker.selectOption(workspaces()[root] ?? "");
      await tab.waitForURL(running.url + "/");
    } finally {
      await tab.close();
      await fetch(`${running.base}/w/${otherId}/api/stop`, { method: "POST" });
    }
  });
});

describe("a link from the terminal brings the page already open to the card (T378)", () => {
  const BOARD = "renvoi";

  test("the open page goes to the card and says so, and the link's tab is told to close", async () => {
    const [id] = await agent(
      `board new "Renvoi" --id ${BOARD} --format kanban\nadd task "Livrer" --lane todo`,
    );
    // As a terminal opens it: a request of its own, the page meanwhile open in its tab.
    const response = await fetch(`${running.url}/go/${BOARD}/${id}`);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("window.close()");
    await until("the page shows the card", async () => {
      return (await page.evaluate(() => location.hash)) === `#/b/${BOARD}/${id}`;
    });
    await agent(`board rm ${BOARD}`);
    // Whatever boards the tests before left: alone, this one leaves none.
    await until("the page has left the board removed", async () => {
      return !(await page.evaluate(() => location.hash)).startsWith(`#/b/${BOARD}`);
    });
  });

  test("a page hidden a moment ago, by the link's own tab, goes; one out of sight for a while stays (T518)", async () => {
    const [id] = await agent(
      `board new "Renvoi" --id ${BOARD} --format kanban\nadd task "Livrer" --lane todo`,
    );
    const hide = () =>
      page.evaluate(() => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
        document.dispatchEvent(new Event("visibilitychange"));
      });
    const link = () => fetch(`${running.url}/go/${BOARD}/${id}`, { redirect: "manual" });
    try {
      // The link's tab has just hidden this one, in the same window: it is still the page the reader sees.
      await hide();
      expect((await link()).status).toBe(200);
      await until("the page shows the card", async () =>
        (await page.evaluate(() => location.hash)).endsWith(id),
      );
      await page.evaluate((board) => {
        location.hash = `#/b/${board}`;
      }, BOARD);
      // Hidden for longer than a link takes: the link's tab shows the card, the page stays.
      await Bun.sleep(JUST_HIDDEN_MS + 1000);
      const response = await link();
      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toEndWith(`#/b/${BOARD}/${id}`);
      expect(await page.evaluate(() => location.hash)).toBe(`#/b/${BOARD}`);
    } finally {
      await page.evaluate(() => {
        Reflect.deleteProperty(document, "hidden");
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await agent(`board rm ${BOARD}`);
    }
  });
  test("the page's own tab sent to a link shows the board and the card, not the word for another tab (T635)", async () => {
    const [id] = await agent(
      `board new "Renvoi" --id ${BOARD} --format kanban\nadd task "Livrer" --lane todo`,
    );
    try {
      // Typed in the address bar of the tab that shows Sideco: the page leaving is the one the link would send.
      // It says at once that it is out of sight: the link answers with the card, without waiting its time out.
      const asked = Date.now();
      const answer = page.waitForResponse((r) => r.url().includes(`/go/${BOARD}/`));
      await page.goto(`${running.url}/go/${BOARD}/${id}`);
      expect((await answer).status()).toBe(302);
      expect(Date.now() - asked).toBeLessThan(GO_WAIT_MS);
      await until(
        "the tab shows the card on its board",
        async () => (await page.evaluate(() => location.hash)) === `#/b/${BOARD}/${id}`,
      );
      await card(id ?? "").waitFor();
    } finally {
      await agent(`board rm ${BOARD}`);
      // The suite goes on from the page's own address, as it began.
      await page.goto(`${running.url}/`);
    }
  });
});

describe("a system notification when Claude points while the page is hidden (T379)", () => {
  const BOARD = "prevenir";

  test("asked once from the focus bar, then told while hidden, and a click opens the card", async () => {
    // The browser's own notifications cannot be seen from here: a stand-in notes them, permission not yet asked.
    await page.evaluate(() => {
      const told: { title: string; body?: string; tag?: string }[] = [];
      class Stand {
        static permission: NotificationPermission = "default";
        static async requestPermission(): Promise<NotificationPermission> {
          Stand.permission = "granted";
          return "granted";
        }
        onclick: (() => void) | null = null;
        constructor(title: string, options: NotificationOptions = {}) {
          told.push({ title, body: options.body, tag: options.tag });
          Object.assign(window, { lastTold: this });
        }
        close(): void {}
      }
      // Marked, so that a failure says whether the page still has the stand-in (T704).
      Object.assign(window, { Notification: Stand, told, standIn: true });
    });
    const [first, second] = await agent(
      `board new "Prévenir" --id ${BOARD} --format kanban\nadd task "Livrer" --lane todo\nadd task "Facturer" --lane todo`,
    );
    await page.evaluate((board) => {
      location.hash = `#/b/${board}`;
    }, BOARD);
    await agent(`focus ${first} --why "Qui livre ?"`, BOARD);
    const ask = page.getByRole("button", {
      name: /Notify me when Claude needs me|Me notifier quand Claude a besoin de moi/,
    });
    try {
      await ask.click();
    } catch (error) {
      // Seen to fail under load, not reproduced since (T704): what the page holds is said, for the next time.
      console.log(
        "T704 state when Notify me was not offered:",
        JSON.stringify(
          await page.evaluate(() => ({
            standIn: "standIn" in window,
            perm: (window as unknown as { Notification?: { permission?: string } }).Notification?.permission,
            bar: document.querySelector(".focus-bar")?.hasAttribute("hidden"),
            barText: document.querySelector(".focus-bar")?.textContent,
            hash: location.hash,
            nav: (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)
              ?.type,
          })),
        ),
      );
      throw error;
    }
    await until("the button goes once allowed", async () => (await ask.count()) === 0);

    await page.evaluate(() =>
      Object.defineProperty(document, "visibilityState", { get: () => "hidden", configurable: true }),
    );
    await agent(`focus ${second} --why "Qui facture ?"`, BOARD);
    await until("the hidden page tells", async () => {
      const told = await page.evaluate(() => (window as unknown as { told: unknown[] }).told.length);
      return told === 1;
    });
    const told = await page.evaluate(
      () => (window as unknown as { told: { title: string; body?: string; tag?: string }[] }).told[0],
    );
    expect(told?.title).toMatch(/(« Facturer »|“Facturer”)/);
    expect(told?.body).toBe("Qui facture ?");
    expect(told?.tag).toMatch(/^sideco-focus:/);

    await page.evaluate(() => {
      Reflect.deleteProperty(document, "visibilityState");
      location.hash = "#/boards";
      (window as unknown as { lastTold: { onclick: () => void } }).lastTold.onclick();
    });
    await until(
      "a click opens the card",
      async () => (await page.evaluate(() => location.hash)) === `#/b/${BOARD}/${second}`,
    );
    await agent(`board rm ${BOARD}`);
    await until("the page has left the board removed", async () => {
      return !(await page.evaluate(() => location.hash)).startsWith(`#/b/${BOARD}`);
    });
  });
});

describe("a story map's activity carried by its card (T524)", () => {
  test("goes past the next activity with all its columns, in one gesture", async () => {
    const [first, , filter, second] = await agent(
      'board new "Glisse" --format story-map --id glisse-activite\nadd activity "Chercher" --col 1\nadd step "Taper" --col 1\nadd step "Filtrer" --col 2\nadd activity "Payer" --col 3\nadd step "Régler" --col 3',
    );
    await page.locator(".board-picker select").selectOption("glisse-activite");
    await card(first).waitFor();
    const there = await centre(second);
    await dragTo(first, there.x, there.y);
    await until("Chercher is past Payer", async () => (await elementOf("glisse-activite", first))?.col === 2);
    // Its second step came along, behind it.
    expect((await elementOf("glisse-activite", filter))?.col).toBe(3);
    await agent("board rm glisse-activite");
    await leftBoard("glisse-activite");
  });

  test("by the number of its first column, too, all its columns go with it", async () => {
    const [first, , filter, second] = await agent(
      'board new "Glisse" --format story-map --id glisse-numero\nadd activity "Chercher" --col 1\nadd step "Taper" --col 1\nadd step "Filtrer" --col 2\nadd activity "Payer" --col 3\nadd step "Régler" --col 3',
    );
    await page.locator(".board-picker select").selectOption("glisse-numero");
    await card(first).waitFor();
    const one = await page.locator(".band-step-label", { hasText: /^1$/ }).boundingBox();
    const three = await page.locator(".band-step-label", { hasText: /^3$/ }).boundingBox();
    if (!one || !three) throw new Error("no step numbers");
    await page.mouse.move(one.x + one.width / 2, one.y + one.height / 2);
    await page.mouse.down();
    await page.mouse.move(three.x + three.width / 2, three.y + three.height / 2, { steps: 12 });
    await page.locator(".drop-hint.is-lane-drop").waitFor();
    await page.mouse.up();
    await until("Chercher is past Payer", async () => (await elementOf("glisse-numero", first))?.col === 2);
    expect((await elementOf("glisse-numero", filter))?.col).toBe(3);
    expect((await elementOf("glisse-numero", second))?.col).toBe(1);
    await agent("board rm glisse-numero");
    await leftBoard("glisse-numero");
  });
});

describe("the bars, path and turn (T526)", () => {
  test("the board is named as text with its open notes apart; the unread changes open the History", async () => {
    await agent(
      'board new "Chemin" --format kanban --id chemin\nadd story "Une" --lane todo --alias une\nnote "À voir" --on @une',
    );
    await page.locator(".board-picker select").selectOption("chemin");
    await page.locator(".board-title", { hasText: /^Chemin$/ }).waitFor();
    expect(await page.locator(".board-picker .notes-chip").textContent()).toBe("1");
    expect(await page.locator("nav.top-board").getAttribute("aria-label")).toBeTruthy();
    expect(await page.locator(".pass button.primary").getAttribute("data-key")).toBeTruthy();
    await page.locator(".pending-count").click();
    await page.locator(".history-panel:not([hidden])").waitFor();
    await agent("board rm chemin");
    await leftBoard("chemin");
  });
});

describe("the picker shows the workshop (T519)", () => {
  test("the board shown is named after its workshop's colours, as on its home tile; Every board shows none", async () => {
    await agent(
      'board new "Atelier" --format kanban --id atelier-kanban\nboard new "Domaine" --format event-storming --id atelier-domaine',
    );
    const strip = () =>
      page.locator(".board-picker").evaluate((picker) => {
        const swatches = picker.querySelector(".format-swatches");
        const title = picker.querySelector(".board-title");
        return {
          hidden: swatches?.getAttribute("aria-hidden"),
          first: swatches !== null && title !== null && (swatches.compareDocumentPosition(title) & 4) !== 0,
          styles: [...(swatches?.children ?? [])].map((s) => s.getAttribute("style")),
        };
      });
    const boards = [
      ["atelier-kanban", "kanban", "Atelier"],
      ["atelier-domaine", "event-storming", "Domaine"],
    ] as const;
    for (const [id, format, title] of boards) {
      await page.locator(".board-picker select").selectOption(id);
      await page.locator(".board-title", { hasText: new RegExp(`^${title}$`) }).waitFor();
      const types = FORMATS.find((f) => f.id === format)?.types ?? [];
      expect(await strip()).toEqual({
        hidden: "true",
        first: true,
        styles: types.map((type) => `background:${type.fill}`),
      });
    }
    await page.locator(".board-picker select").selectOption("");
    await page.locator(".board-picker .format-swatches").waitFor({ state: "detached" });
    await agent("board rm atelier-kanban\nboard rm atelier-domaine");
  });
});

describe("the panel opens on a tab that has something to say (T539)", () => {
  test("Notes when a note waits for the reader, otherwise Detail for a chosen card, never Session", async () => {
    const [waiting] = await agent(
      'board new "Attente" --format kanban --id onglet-attente\nadd story "Une" --lane todo --alias une\nnote "Qui valide ?" --on @une',
    );
    const [calm] = await agent(
      'board new "Calme" --format kanban --id onglet-calme\nadd story "Deux" --lane todo',
    );
    // The tab a fresh page settles on: read again after a repaint, so that a flip on the next one is seen.
    const opened = async (hash: string) => {
      const tab = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      try {
        await tab.goto(`${running.url}/${hash}`);
        await tab.locator("g.card").first().waitFor();
        const selected = () => tab.locator('.tab[aria-selected="true"]').getAttribute("id");
        const first = await selected();
        await tab.evaluate(
          () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
        );
        expect(await selected()).toBe(first);
        return first;
      } finally {
        await tab.close();
      }
    };
    try {
      expect(await opened("#/b/onglet-attente")).toBe("tab-notes");
      // The note waiting wins over the card the address names.
      expect(await opened(`#/b/onglet-attente/${waiting}`)).toBe("tab-notes");
      expect(await opened("#/b/onglet-calme")).toBe("tab-notes");
      expect(await opened(`#/b/onglet-calme/${calm}`)).toBe("tab-detail");
    } finally {
      await agent("board rm onglet-attente\nboard rm onglet-calme");
    }
  });

  test("the live moment reads at 4.5:1 at least on the dark ground", async () => {
    const tab = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: "dark" });
    try {
      await tab.goto(running.url);
      const ratio = await tab.evaluate(() => {
        const live = document.body.appendChild(document.createElement("span"));
        live.className = "moment-live";
        const ground = getComputedStyle(document.documentElement).getPropertyValue("--surface");
        const probe = document.body.appendChild(document.createElement("i"));
        probe.style.color = ground;
        // Computed colours come back as rgb(): three numbers, or the probe says nothing.
        const rgb = (c: string) => {
          const parts = (c.match(/^rgba?\((\d+), (\d+), (\d+)/) ?? []).slice(1).map(Number);
          if (parts.length !== 3) throw new Error(`not an rgb colour: ${c}`);
          return parts;
        };
        const lum = (c: string) => {
          const [r, g, b] = rgb(c).map((v) => {
            const x = v / 255;
            return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
        };
        const [a, b] = [lum(getComputedStyle(live).color), lum(getComputedStyle(probe).color)];
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      });
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    } finally {
      await tab.close();
    }
  });
});

describe("the notes read at a glance (T516)", () => {
  test("one line per discussion, one open at a time, filtered For you first", async () => {
    const [first, second, third, asked, other, answered, again] = await agent(
      'board new "Fils" --format kanban --id fils-lignes\nadd story "Une" --lane todo --alias a\nadd story "Deux" --lane todo --alias b\nadd story "Trois" --lane todo --alias c\nnote "Qui valide ?" --on @a\nnote "Et le délai ?" --on @b\nnote "On garde ?" --on @c\nnote "Et le stock ?" --on @a',
    );
    for (const id of [first, second, third, asked, other, answered, again]) expect(id).toBeDefined();
    // The third card's discussion already answered by the reader: it waits for Claude.
    const reply = await fetch(`${running.url}/api/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        actor: "human",
        commands: parseBatch(`reply ${answered} "Oui."`, "fils-lignes"),
      }),
    });
    expect(reply.ok).toBe(true);
    const lineOf = (id: string | undefined) => page.locator(`.notes [data-thread="${id}"] .thread-line`);
    const selected = async (id: string | undefined) =>
      (await card(id ?? "").getAttribute("class"))?.includes("is-selected") ?? false;
    try {
      await page.locator(".board-picker select").selectOption("fils-lignes");
      await page.locator("#tab-notes").click();
      const filters = page.locator(".notes-filter");
      await filters.first().waitFor();
      expect(await filters.allTextContents()).toEqual(["For you 3", "For Claude 1", "All 4"]);
      expect(await page.locator('.notes-filter[aria-pressed="true"]').textContent()).toBe("For you 3");
      const lines = page.locator(".notes .note-list > .thread");
      const open = page.locator(".notes .note-list > .thread:not(.is-folded)");
      expect(await lines.count()).toBe(3);
      expect(await open.count()).toBe(1);
      expect(await open.getAttribute("data-thread")).toBe(asked);
      // From the keyboard, another line opens its discussion, folds the one open, shows its card,
      // and keeps the keyboard on the line it pressed.
      await lineOf(other).focus();
      await page.keyboard.press("Enter");
      await until(
        "the second discussion open",
        async () => (await open.getAttribute("data-thread")) === other,
      );
      expect(await open.count()).toBe(1);
      expect(await lineOf(other).getAttribute("aria-expanded")).toBe("true");
      // Open, its line and its card's name are targets of 24 px at least (WCAG 2.5.8; S471, T558).
      for (const target of [lineOf(other), open.locator(".thread-on")])
        expect((await target.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(24);
      await until("its card chosen", () => selected(second));
      const focused = () => page.evaluate(() => document.activeElement?.getAttribute("data-focus"));
      expect(await focused()).toBe(`thread-line-${other}`);
      // Its line folds it again: nothing open, the keyboard still there.
      await page.keyboard.press("Enter");
      await until("none open", async () => (await open.count()) === 0);
      expect(await focused()).toBe(`thread-line-${other}`);
      // A card's second discussion stays open when its card's name in it is clicked, the card not chosen yet.
      await lineOf(again).click();
      await until(
        "the card's second discussion open",
        async () => (await open.getAttribute("data-thread")) === again,
      );
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.press("Escape");
      await until("nothing chosen", async () => !(await selected(first)));
      await open.locator(".thread-on").click();
      await until("its card chosen again", () => selected(first));
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      expect(await open.getAttribute("data-thread")).toBe(again);
      // A card chosen on the board opens its discussion, even one the filter leaves out.
      await card(third).click();
      await until(
        "the chosen card's discussion open",
        async () => (await open.getAttribute("data-thread")) === answered,
      );
      expect(await page.locator('.notes-filter[aria-pressed="true"]').textContent()).toBe("For you 3");
      await page.locator('.notes-filter[data-filter="all"]').click();
      await until("all four listed", async () => (await lines.count()) === 4);
    } finally {
      await page.keyboard.press("Escape");
      await agent("board rm fils-lignes");
      await leftBoard("fils-lignes");
    }
  });
});

describe("a card read in a sheet (T543)", () => {
  test("V reads the chosen card beside it: its detail, its discussions, a note on it; Escape gives the card back", async () => {
    const [a, b, asked, again] = await agent(
      'board new "Feuille" --format kanban --id feuille-lecture\nadd story "Lire au large" --lane todo --alias a --detail "**Pourquoi** : lire un détail long sans le panneau étroit."\nadd story "Autre" --lane todo --alias b\nnote "Qui relit ?" --on @a\nnote "Et les images ?" --on @a\nnote "Ailleurs ?" --on @b',
    );
    for (const id of [a, b, asked, again]) expect(id).toBeDefined();
    const sheet = page.locator(".card-sheet");
    const notesOf = sheet.locator(".note-list > .thread");
    try {
      await page.locator(".board-picker select").selectOption("feuille-lecture");
      await card(a ?? "").click();
      await card(a ?? "").focus();
      await page.keyboard.press("v");
      await sheet.waitFor();
      expect(await sheet.locator("h2").first().textContent()).toBe(`${a} · Lire au large`);
      expect(await sheet.locator(".card-sheet-detail strong").textContent()).toBe("Pourquoi");
      // Its own discussions, one open at a time, with no filter: they are all the card's.
      expect(await notesOf.count()).toBe(2);
      expect(await sheet.locator(".note-list > .thread:not(.is-folded)").count()).toBe(1);
      expect(await sheet.locator(".notes-filter").count()).toBe(0);
      // The card stays in sight, left of the sheet.
      await until("the card beside the sheet", async () => {
        const [c, box] = await Promise.all([card(a ?? "").boundingBox(), sheet.boundingBox()]);
        return c !== null && box !== null && c.x + c.width <= box.x && c.x >= 0;
      });
      // A note written in the sheet is on the card.
      await sheet.locator('[name="note"]').fill("Écrite dans la feuille");
      await sheet.locator('[name="note"]').press("Enter");
      await until("the note is on the card", async () => {
        const board = (await workspace()).boards.find((x) => x.id === "feuille-lecture");
        return board?.notes.some((n) => n.text === "Écrite dans la feuille" && n.target === a) ?? false;
      });
      await until("three discussions in the sheet", async () => (await notesOf.count()) === 3);
      // The sheet follows the card chosen on the board.
      await card(b ?? "").click();
      await until("the sheet reads the other card", async () =>
        ((await sheet.locator("h2").first().textContent()) ?? "").startsWith(`${b} ·`),
      );
      // Escape closes it and gives that card the keyboard.
      await sheet.focus();
      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "hidden" });
      expect(
        await page.evaluate(() => document.activeElement?.closest("g.card")?.getAttribute("data-id")),
      ).toBe(b);
      // From the panel's detail too; V in the sheet closes it.
      await page.locator("#tab-detail").click();
      await page.locator(".card-sheet-open").click();
      await sheet.waitFor();
      await page.keyboard.press("v");
      await sheet.waitFor({ state: "hidden" });
      // V again on the card closes what V opened; its × too.
      await card(a ?? "").focus();
      await page.keyboard.press("v");
      await sheet.waitFor();
      // Its discussions are anchored once, in the Notes tab, where goTo leads.
      expect(await page.locator(`#thread-${asked}`).count()).toBe(1);
      await card(a ?? "").focus();
      await page.keyboard.press("v");
      await sheet.waitFor({ state: "hidden" });
      await page.keyboard.press("v");
      await sheet.waitFor();
      await sheet.locator(".card-sheet-close").click();
      await sheet.waitFor({ state: "hidden" });
      // Closed, it holds no field: R answers in the Notes tab.
      expect(await sheet.locator("textarea").count()).toBe(0);
      await card(a ?? "").focus();
      await page.keyboard.press("r");
      await until("the answer field of the Notes tab has the keyboard", async () =>
        page.evaluate(
          () =>
            document.activeElement?.closest(".notes") !== null &&
            document.activeElement?.tagName === "TEXTAREA",
        ),
      );
      // A card removed under its sheet closes it.
      await card(b ?? "").focus();
      await page.keyboard.press("v");
      await sheet.waitFor();
      await agent(`rm ${b}`, "feuille-lecture");
      await sheet.waitFor({ state: "hidden" });
    } finally {
      await page.keyboard.press("Escape");
      await agent("board rm feuille-lecture");
      await leftBoard("feuille-lecture");
    }
  });

  test("E writes the detail in the sheet, as in the panel: ⌘↵ keeps it, Escape leaves it (T553)", async () => {
    const [a, b] = await agent(
      'board new "Feuille écrite" --format kanban --id feuille-ecrite\nadd story "Écrire au large" --lane todo --alias a --detail "Avant"\nadd story "Voisine" --lane todo --alias b',
    );
    for (const id of [a, b]) expect(id).toBeDefined();
    const panelField = page.locator('.card-panel textarea[name="detail"]');
    const focused = () =>
      page.evaluate(
        () =>
          document.activeElement?.closest(".card-panel") !== null &&
          document.activeElement?.getAttribute("name") === "detail",
      );
    const sheet = page.locator(".card-sheet");
    const field = sheet.locator('textarea[name="detail"]');
    const detailOf = async () =>
      (await workspace()).boards.find((x) => x.id === "feuille-ecrite")?.elements.find((e) => e.id === a)
        ?.detail;
    try {
      await page.locator(".board-picker select").selectOption("feuille-ecrite");
      await card(a ?? "").click();
      await card(a ?? "").focus();
      await page.keyboard.press("v");
      await sheet.waitFor();
      // E in the sheet opens the field there, not in the panel; its words are the detail's.
      await sheet.focus();
      await page.keyboard.press("e");
      await field.waitFor();
      expect(await page.locator('.card-panel textarea[name="detail"]').count()).toBe(0);
      expect(await field.inputValue()).toBe("Avant");
      expect(await page.evaluate(() => document.activeElement?.getAttribute("name"))).toBe("detail");
      // Escape leaves the detail as it was, the sheet open, the keyboard on its button to write it.
      await page.keyboard.type("Oublié ");
      await page.keyboard.press("Escape");
      await field.waitFor({ state: "detached" });
      expect(await sheet.isVisible()).toBe(true);
      expect(await page.evaluate(() => document.activeElement?.classList.contains("card-sheet-edit"))).toBe(
        true,
      );
      expect(await detailOf()).toBe("Avant");
      // E on the card, its sheet open, writes there too; ⌘↵ or Ctrl+Enter keeps the words, shown in the sheet.
      await card(a ?? "").focus();
      await page.keyboard.press("e");
      await field.waitFor();
      await field.fill("**Après**, écrit dans la feuille");
      await page.keyboard.press("ControlOrMeta+Enter");
      await until("the detail kept", async () => (await detailOf()) === "**Après**, écrit dans la feuille");
      await field.waitFor({ state: "detached" });
      expect(await sheet.locator(".card-sheet-detail strong").textContent()).toBe("Après");
      expect(
        await page.evaluate(() => document.activeElement?.closest("g.card")?.getAttribute("data-id")),
      ).toBe(a);
      // The sheet closed while writing, the words move to the panel, kept.
      await sheet.locator(".card-sheet-edit").click();
      await field.fill("Gardé");
      await sheet.locator(".card-sheet-close").click();
      await sheet.waitFor({ state: "hidden" });
      expect(await panelField.inputValue()).toBe("Gardé");
      await until("the keyboard in the panel's field", focused);
      await panelField.press("Escape");
      // Opened again on that card, the sheet writes its detail in it, not in nowhere.
      await card(a ?? "").focus();
      await page.keyboard.press("v");
      await sheet.waitFor();
      await page.keyboard.press("e");
      await field.waitFor();
      expect(await field.inputValue()).toBe("**Après**, écrit dans la feuille");
      // Another card chosen while writing: the sheet follows it, the words go on in the panel, the keyboard in them.
      await field.fill("Suivi");
      await card(b ?? "").click();
      await until("the sheet reads the other card", async () =>
        ((await sheet.locator("h2").first().textContent()) ?? "").startsWith(`${b} ·`),
      );
      await until("the words in the panel's field", async () => (await panelField.inputValue()) === "Suivi");
      await until("the keyboard in the panel's field", focused);
      await panelField.press("Escape");
    } finally {
      await page.keyboard.press("Escape");
      await agent("board rm feuille-ecrite");
      await leftBoard("feuille-ecrite");
    }
  });
});

// Last: the sample board takes card ids, which the tests above count on.
describe("a newcomer's welcome (T529)", () => {
  test("the empty home offers a sample board, and its first board says three gestures until closed", async () => {
    // The sample is offered while there is no board: the boards of the tests above go first.
    const left = (await workspace()).boards.map((b) => `board rm ${b.id}`);
    if (left.length > 0) await agent(left.join("\n"));
    const tab = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    try {
      await tab.goto(running.url);
      await tab.getByRole("button", { name: "Try a sample board" }).click();
      await tab.waitForFunction(() => location.hash.endsWith("/b/ordering-a-coffee"));
      await tab.locator("g.card").nth(5).waitFor();
      expect(await tab.locator("g.card").count()).toBe(6);
      const steps = tab.locator(".first-steps");
      await steps.waitFor();
      expect(await steps.locator("li").count()).toBe(3);
      await steps.getByRole("button", { name: "Got it" }).click();
      expect(await steps.isHidden()).toBe(true);
      await tab.reload();
      await tab.locator("g.card").first().waitFor();
      expect(await steps.isHidden()).toBe(true);
    } finally {
      await tab.close();
      await agent("board rm ordering-a-coffee");
    }
  });

  test("the empty home offers the templates; one click makes its boards and opens the first (T375)", async () => {
    const left = (await workspace()).boards.map((b) => `board rm ${b.id}`);
    if (left.length > 0) await agent(left.join("\n"));
    const tab = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    try {
      await tab.goto(running.url);
      await tab.getByRole("button", { name: "Start with Product" }).click();
      await tab.waitForFunction(() => location.hash.endsWith("/b/journey"));
      const boards = (await workspace()).boards.map((b) => [b.id, b.format, b.elements.length]);
      expect(boards).toEqual([
        ["journey", "story-map", 0],
        ["work", "kanban", 0],
        ["what-next", "impact-effort", 0],
      ]);
    } finally {
      await tab.close();
      await agent("board rm journey\nboard rm work\nboard rm what-next");
    }
  });
});

describe("a workshop's folded guide (T530)", () => {
  test("the palette folds the guide under the question; a tag points at it until it is first opened", async () => {
    await agent('board new "Guided" --format flow --id guided\nadd action "Start"');
    const tab = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    try {
      await tab.goto(`${running.url}/#/b/guided`);
      const guide = tab.locator(".palette details.guide");
      await guide.waitFor();
      expect(await guide.getAttribute("open")).toBeNull();
      expect(await guide.locator(".guide-new").count()).toBe(1);
      await guide.locator("summary").click();
      expect(await guide.locator("li").count()).toBe(3);
      await guide.locator(".guide-new").waitFor({ state: "hidden" });
      await tab.reload();
      await tab.locator(".palette details.guide").waitFor();
      expect(await tab.locator(".palette .guide-new").count()).toBe(0);
    } finally {
      await tab.close();
      await agent("board rm guided");
    }
  });
});

describe("the boards' palette, on a computer (T536)", () => {
  test("on a phone's width, B then B still gives the keyboard to the native list", async () => {
    const tab = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await agent('board new "Étroit" --format kanban --id etroit\nadd task "Un" --lane todo');
      // Its board in the address: a page opened on the project alone shows its home (T616).
      await tab.goto(`${running.url}/#/b/etroit`);
      await tab.locator("g.card").first().waitFor();
      await tab.locator("g.card").first().focus();
      await tab.keyboard.press("b");
      await tab.keyboard.press("b");
      await until(
        "the native list holds the keyboard",
        async () =>
          (await tab.evaluate(() => (document.activeElement as HTMLSelectElement | null)?.name)) === "board",
      );
      expect(await tab.locator("dialog.board-palette[open]").count()).toBe(0);
    } finally {
      await tab.close();
      await agent("board rm etroit");
    }
  });

  test("the title clicked opens it; typing keeps the boards that match; Enter goes, Escape closes", async () => {
    await agent('board new "Palette un" --format kanban --id palette-un\nadd task "Un" --lane todo');
    await agent('board new "Palette deux" --format flow --id palette-deux\nadd action "Deux"');
    try {
      // The page may still be catching up with the boards the tests before changed: the board known first (T554).
      await page.locator('select[name="board"] option[value="palette-un"]').waitFor({ state: "attached" });
      await page.evaluate(() => {
        location.hash = "#/b/palette-un";
      });
      await until(
        "the board is shown",
        async () => (await page.locator(".board-picker .board-title").textContent()) === "Palette un",
      );
      await page.locator(".board-picker select").click();
      const palette = page.locator("dialog.board-palette[open]");
      await palette.waitFor();
      expect(await palette.locator('li[aria-current="true"]').textContent()).toContain("Palette un");
      expect(await palette.locator('li[aria-current="true"] .format-swatches').count()).toBe(1);
      await page.keyboard.type("deux");
      await until(
        "the boards that match",
        async () => (await palette.locator('li[role="option"]').count()) === 1,
      );
      await page.keyboard.press("Enter");
      await until("the board typed is shown", async () =>
        (await page.evaluate(() => location.hash)).endsWith("palette-deux"),
      );
      expect(await palette.count()).toBe(0);
      // The arrows choose, Escape leaves the board as it is.
      await page.keyboard.press("b");
      await page.keyboard.press("b");
      await palette.waitFor();
      await page.keyboard.press("ArrowDown");
      expect(await palette.locator('li[aria-selected="true"]').count()).toBe(1);
      await page.keyboard.press("Escape");
      await palette.waitFor({ state: "detached" });
      expect(await page.evaluate(() => location.hash)).toEndWith("palette-deux");
    } finally {
      await agent("board rm palette-un\nboard rm palette-deux");
    }
  });
});

describe("folders of boards (T520)", () => {
  test("boards chosen on the home page, by their box, Cmd, Shift or Space, put in a folder at once; one Undo takes it back (S533, T709)", async () => {
    const ids = ["lot-un", "lot-deux", "lot-trois", "lot-quatre"];
    await agent(
      ids
        .map((id, i) => `board new "Lot ${["Un", "Deux", "Trois", "Quatre"][i]}" --format kanban --id ${id}`)
        .join("\n"),
    );
    const folderOf = async (id: string) => (await workspace()).boards.find((b) => b.id === id)?.folder;
    const tile = (id: string) => page.locator(`.home a.board-tile[data-board="${id}"]`);
    const box = (id: string) =>
      page.locator(`.home li:has(a.board-tile[data-board="${id}"]) input.board-pick`);
    const bar = page.locator(".home .board-pick-bar");
    const undo = page.locator(".toast button", { hasText: "Undo" });
    try {
      await page.evaluate(() => {
        location.hash = "#/boards";
      });
      await tile("lot-un").waitFor();
      expect(await bar.count()).toBe(0);

      // Its box chooses a board; the bar says how many.
      await tile("lot-un").hover();
      await box("lot-un").check();
      await bar.waitFor();
      expect(await bar.locator(".board-pick-count").textContent()).toBe("1 board chosen");
      // Cmd or Ctrl and a click: one more, the board not opened.
      await tile("lot-trois").click({ modifiers: ["ControlOrMeta"] });
      await until(
        "2 chosen",
        async () => (await bar.locator(".board-pick-count").textContent()) === "2 boards chosen",
      );
      expect(await page.evaluate(() => location.hash)).toBe("#/boards");
      // Escape lets them all go.
      await tile("lot-trois").focus();
      await page.keyboard.press("Escape");
      await bar.waitFor({ state: "detached" });
      // Space on a tile chooses it, where it scrolled the page; Shift and a click, the run to it.
      await tile("lot-un").focus();
      await page.keyboard.press(" ");
      await bar.waitFor();
      await tile("lot-trois").click({ modifiers: ["Shift"] });
      await until(
        "3 chosen",
        async () => (await bar.locator(".board-pick-count").textContent()) === "3 boards chosen",
      );
      expect(await box("lot-quatre").isChecked()).toBe(false);
      await shot("709-boards-chosen");
      await page.emulateMedia({ colorScheme: "dark" });
      try {
        await shot("709-boards-chosen-dark");
      } finally {
        await page.emulateMedia({ colorScheme: "light" });
      }

      // Put in a folder: one sheet, one batch; one Undo takes them all back.
      await bar.getByRole("button", { name: "Put in a folder…" }).click();
      const sheet = page.locator("dialog.file-boards");
      await sheet.locator('input[name="folder"]').fill("Archive");
      await sheet.getByRole("button", { name: "Put there" }).click();
      await until("three boards in Archive", async () =>
        (await Promise.all(["lot-un", "lot-deux", "lot-trois"].map(folderOf))).every((f) => f === "Archive"),
      );
      expect(await folderOf("lot-quatre")).toBeUndefined();
      await bar.waitFor({ state: "detached" });
      await undo.click();
      await until("the three in no folder again", async () =>
        (await Promise.all(["lot-un", "lot-deux", "lot-trois"].map(folderOf))).every((f) => f === undefined),
      );
    } finally {
      for (const id of ids) await agent(`board rm ${id}`).catch(() => undefined);
    }
  });

  test("boards chosen on the home page removed at once, asked first, the titles said; one Undo brings them all back (S533, T710)", async () => {
    const ids = ["rm-un", "rm-deux", "rm-trois"];
    await agent(
      `board new "Rm Un" --format kanban --id rm-un\nadd task "Une" --lane todo\nboard new "Rm Deux" --format kanban --id rm-deux\nboard new "Rm Trois" --format kanban --id rm-trois`,
    );
    const live = async () =>
      (await workspace()).boards
        .map((b) => b.id)
        .filter((id) => ids.includes(id))
        .sort();
    const tile = (id: string) => page.locator(`.home a.board-tile[data-board="${id}"]`);
    const bar = page.locator(".home .board-pick-bar");
    const sheet = page.locator("dialog.remove-boards");
    const undo = page.locator(".toast button", { hasText: "Undo" });
    try {
      await page.evaluate(() => {
        location.hash = "#/boards";
      });
      await tile("rm-un").waitFor();
      await tile("rm-un").click({ modifiers: ["ControlOrMeta"] });
      await tile("rm-deux").click({ modifiers: ["ControlOrMeta"] });
      await until(
        "2 chosen",
        async () => (await bar.locator(".board-pick-count").textContent()) === "2 boards chosen",
      );

      // Asked first: the titles, the cards, and the keyboard on the answer that keeps them.
      await bar.getByRole("button", { name: "Remove…" }).click();
      await sheet.waitFor();
      expect(await sheet.locator("h2").textContent()).toBe("Remove 2 boards?");
      expect(await sheet.locator("li").allTextContents()).toEqual(["Rm Un", "Rm Deux"]);
      expect(await sheet.locator("p").textContent()).toContain("1 card");
      expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Cancel");
      await shot("710-remove-boards");
      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "hidden" });
      expect(await live()).toEqual(["rm-deux", "rm-trois", "rm-un"]);
      // The sheet's own Escape leaves the boards chosen.
      expect(await bar.locator(".board-pick-count").textContent()).toBe("2 boards chosen");

      await bar.getByRole("button", { name: "Remove…" }).click();
      await sheet.getByRole("button", { name: "Remove", exact: true }).click();
      await until("both removed", async () => JSON.stringify(await live()) === JSON.stringify(["rm-trois"]));
      await bar.waitFor({ state: "detached" });
      await undo.click();
      await until("both back", async () => (await live()).length === 3);
      expect((await workspace()).boards.find((b) => b.id === "rm-un")?.elements.length).toBe(1);
    } finally {
      for (const id of ids) await agent(`board rm ${id}`).catch(() => undefined);
    }
  });

  test("a folder renamed from the home page: in place, said before it empties or joins, one Undo beside it (T699)", async () => {
    const ids = ["dos-un", "dos-deux", "dos-trois", "dos-quatre"];
    await agent(
      [
        'board new "Un" --format kanban --id dos-un --folder "Équipe"',
        'board new "Deux" --format kanban --id dos-deux --folder "Équipe"',
        'board new "Trois" --format kanban --id dos-trois --folder "Produit"',
        'board new "Quatre" --format kanban --id dos-quatre --folder "Produit"',
      ].join("\n"),
    );
    const folderOf = async (id: string) => (await workspace()).boards.find((b) => b.id === id)?.folder;
    const heading = (folder: string) => page.locator(`.home h2.board-folder[data-folder="${folder}"]`);
    const field = page.locator(".home input.folder-rename-field");
    const hint = page.locator(".home .board-folder.is-renaming .hint");
    const undo = page.locator(".toast button", { hasText: "Undo" });
    try {
      await page.evaluate(() => {
        location.hash = "#/boards";
      });
      await heading("Équipe").waitFor();

      // A double click: the field in its place, its name in it; renamed by Enter, every board of it at once.
      await heading("Équipe").dblclick();
      await field.waitFor();
      expect(await field.inputValue()).toBe("Équipe");
      await field.fill("Squad");
      await shot("87-folder-rename");
      await page.emulateMedia({ colorScheme: "dark" });
      try {
        await shot("87-folder-rename-dark");
      } finally {
        await page.emulateMedia({ colorScheme: "light" });
      }
      await field.press("Enter");
      await until(
        "both boards in Squad",
        async () => (await folderOf("dos-un")) === "Squad" && (await folderOf("dos-deux")) === "Squad",
      );
      await heading("Squad").waitFor();
      // The home page shows no board to undo on: Undo is said beside it, and takes it all back.
      await undo.click();
      await until(
        "both boards back in Équipe",
        async () => (await folderOf("dos-un")) === "Équipe" && (await folderOf("dos-deux")) === "Équipe",
      );

      // From the keyboard: Rename, just before the folder's first tile.
      await page.locator(".home .board-tile", { hasText: "Trois" }).focus();
      await page.keyboard.press("Shift+Tab");
      await until("the keyboard on Produit's Rename", async () =>
        page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.folder === "Produit"),
      );
      await page.keyboard.press("Enter");
      await field.waitFor();
      // A folder there already: they would be one, said before; leaving the field sends nothing.
      await field.fill("Équipe");
      await until("the joining said", async () => ((await hint.textContent()) ?? "").includes("Joins"));
      await page.keyboard.press("Tab");
      await field.waitFor({ state: "detached" });
      expect(await folderOf("dos-trois")).toBe("Produit");
      // Emptied: its boards would leave it, said before; Escape leaves all as it was.
      await heading("Produit").dblclick();
      await field.fill("");
      await until("the emptying said", async () =>
        ((await hint.textContent()) ?? "").includes("2 boards leave"),
      );
      await field.press("Escape");
      await field.waitFor({ state: "detached" });
      expect(await folderOf("dos-trois")).toBe("Produit");
      // A plain renaming is kept by a click anywhere else, blank page included.
      await heading("Produit").dblclick();
      await field.fill("Prod");
      await page.locator(".home h1").click();
      await until("both boards in Prod", async () => (await folderOf("dos-quatre")) === "Prod");
      await undo.click();
      await until("the boards back in Produit", async () => (await folderOf("dos-quatre")) === "Produit");
      // Emptied by Enter: in none.
      await heading("Produit").dblclick();
      await field.fill("");
      await field.press("Enter");
      await until("the boards in no folder", async () => (await folderOf("dos-trois")) === undefined);
      await undo.click();
      await until("the boards back in Produit", async () => (await folderOf("dos-quatre")) === "Produit");

      // A board of it removed since: the undo is refused, and the page says which board.
      await heading("Équipe").dblclick();
      await field.fill("Squad");
      await field.press("Enter");
      await until("both boards in Squad", async () => (await folderOf("dos-deux")) === "Squad");
      await agent("board rm dos-deux");
      // Claude's word took the toast: the Undo is still offered at the head of History.
      await openHistory();
      await page.locator(".notices-list button", { hasText: "Undo" }).first().click();
      await until("the refusal said", async () =>
        ((await page.locator(".error-bar").textContent()) ?? "").includes("dos-deux"),
      );
      expect(await folderOf("dos-un")).toBe("Squad");
    } finally {
      for (const id of ids) await agent(`board rm ${id}`).catch(() => undefined);
    }
  });

  test("a new board filed from its dialog, in a folder there already or in a new one (T689)", async () => {
    await agent('board new "Déjà rangé" --format kanban --id deja-range --folder "Produit"');
    /** The dialog of a new board, opened from the menu of the board in view. */
    const open = async () => {
      await until("the menu's New board…", async () => {
        if ((await page.locator(".board-menu[open]").count()) === 0)
          await page
            .locator(".board-menu summary")
            .click({ timeout: 500 })
            .catch(() => undefined);
        return (await page.locator(".board-menu[open]").count()) === 1;
      });
      await page.locator(".board-menu .menu-items button", { hasText: "New board…" }).click();
      const dialog = page.locator("dialog.new-board");
      await dialog.waitFor({ state: "visible" });
      return dialog;
    };
    /** A board made from the dialog of a new board, its folder typed in. */
    const made = async (title: string, folder: string, picture?: string): Promise<void> => {
      const dialog = await open();
      await dialog.locator('input[name="title"]').fill(title);
      await dialog.locator('input[name="folder"]').fill(folder);
      await dialog.locator("label.choice", { hasText: "Kanban" }).click();
      if (picture) {
        // The folders the project's boards carry are offered.
        expect(
          await dialog
            .locator("datalist option")
            .evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value)),
        ).toContain(folder);
        await shot(picture);
        await page.emulateMedia({ colorScheme: "dark" });
        try {
          await shot(`${picture}-dark`);
        } finally {
          await page.emulateMedia({ colorScheme: "light" });
        }
      }
      await dialog.locator("button[type=submit]").click();
      await dialog.waitFor({ state: "hidden" });
    };
    try {
      // From a board in view, whose menu makes the new one.
      await page.locator('select[name="board"] option[value="deja-range"]').waitFor({ state: "attached" });
      await page.evaluate(() => {
        location.hash = "#/b/deja-range";
      });
      await until(
        "the board in view",
        async () => (await page.locator(".board-picker .board-title").textContent()) === "Déjà rangé",
      );
      await made("Feuille de route", "Produit", "85-new-board-folder");
      await until(
        "the new board in the folder there already",
        async () => (await workspace()).boards.find((b) => b.id === "feuille-de-route")?.folder === "Produit",
      );
      // A name that nearly is a folder there already is said before it is sent.
      const dialog = await open();
      await dialog.locator('input[name="folder"]').fill("produit ");
      await until("the near folder said", async () =>
        ((await dialog.locator(".hint.is-warning").textContent()) ?? "").includes('"Produit"'),
      );
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      // A folder no board carried yet is made with it.
      await made("Pistes", "Exploration");
      await until(
        "the new board in a new folder",
        async () => (await workspace()).boards.find((b) => b.id === "pistes")?.folder === "Exploration",
      );
      await page.evaluate(() => {
        location.hash = "#/boards";
      });
      await until("both folders over their tiles", async () => {
        const folders = await page.locator(".home h2.board-folder").allTextContents();
        return folders.includes("Produit") && folders.includes("Exploration");
      });
    } finally {
      // Each board alone: one the test did not get to make is no reason to keep the others.
      for (const id of ["deja-range", "feuille-de-route", "pistes"])
        await agent(`board rm ${id}`).catch(() => undefined);
    }
  });

  test("a board filed from its sheet: the list groups it, the palette and the home page too", async () => {
    await agent('board new "Dossier un" --format kanban --id dossier-un\nadd task "Un" --lane todo');
    await agent('board new "Dossier deux" --format kanban --id dossier-deux\nadd task "Deux" --lane todo');
    try {
      await agent('folder "Rangés" --board dossier-deux');
      // The page may still be catching up with the boards the tests before removed: the board to file listed first.
      await page.locator('select[name="board"] option[value="dossier-un"]').waitFor({ state: "attached" });
      await page.evaluate(() => {
        location.hash = "#/b/dossier-un";
      });
      // The board shown is the one filed: the sheet opens on the board in view.
      await until(
        "the board to file is shown",
        async () => (await page.locator(".board-picker .board-title").textContent()) === "Dossier un",
      );
      // The head is painted again as the folder lands: the menu is pressed until it is open (T554).
      await until("the board's menu open", async () => {
        if ((await page.locator(".board-menu[open]").count()) === 0)
          await page
            .locator(".board-menu summary")
            .click({ timeout: 500 })
            .catch(() => undefined);
        return (await page.locator(".board-menu[open]").count()) === 1;
      });
      await page
        .locator(".board-menu .menu-items button", { hasText: "Title, question and folder…" })
        .click();
      const folder = page.locator('dialog.board-sheet input[name="folder"]');
      expect(
        await page
          .locator("dialog.board-sheet datalist option")
          .evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value)),
      ).toContain("Rangés");
      await folder.fill("Rangés");
      await page.locator("dialog.board-sheet button.primary").click();
      const group = page.locator('.board-picker select optgroup[label="Rangés"] option');
      await until("both boards in the folder's group", async () => (await group.count()) === 2);
      await page.locator(".board-picker select").click();
      const palette = page.locator("dialog.board-palette[open]");
      await palette.waitFor();
      expect(await palette.locator(".palette-group").first().textContent()).toBe("Rangés");
      // The board in view is chosen, wherever its folder puts it in the list: Enter alone stays.
      expect(await palette.locator('li[aria-selected="true"]').textContent()).toContain("Dossier un");
      await page.keyboard.type("ranges");
      await until(
        "the boards of the folder",
        async () => (await palette.locator('li[role="option"]').count()) === 2,
      );
      await page.keyboard.press("Escape");
      await page.evaluate(() => {
        location.hash = "#/boards";
      });
      await until("the folder over its row of tiles", async () =>
        (await page.locator(".home h2.board-folder").allTextContents()).includes("Rangés"),
      );
    } finally {
      await agent("board rm dossier-un\nboard rm dossier-deux");
    }
  });
});

describe("⌘↵ from any field of the page (T615)", () => {
  /** A board of its own for each field: the turn handed over on it is the one the test reads. */
  async function boardWith(id: string): Promise<string> {
    const [made] = await agent(
      `board new "Saisie ${id}" --id ${id} --format kanban\nadd task "Avant" --lane todo`,
    );
    await page.locator(".board-picker select").selectOption(id);
    await card(made ?? "").waitFor();
    return made ?? "";
  }
  const boardOf = async (id: string) => (await workspace()).boards.find((b) => b.id === id);
  const handedOver = (id: string) => async () => (await boardOf(id))?.turn?.to === "agent";

  test("in a card's title, it saves the title, then hands the turn to Claude", async () => {
    const id = await boardWith("saisie-titre");
    try {
      await card(id).dblclick();
      const editor = page.locator("textarea.card-editor");
      await editor.fill("Renommée");
      await editor.press("ControlOrMeta+Enter");
      await until(
        "the title saved and the turn Claude's",
        async () =>
          (await elementOf("saisie-titre", id))?.label === "Renommée" && (await handedOver("saisie-titre")()),
      );
    } finally {
      await agent("board rm saisie-titre");
      await leftBoard("saisie-titre");
    }
  });

  test("in the field of a card's labels, it adds them, then hands the turn to Claude", async () => {
    const id = await boardWith("saisie-label");
    try {
      await card(id).click();
      await page.getByRole("tab", { name: "Detail" }).click();
      const field = page.locator(".label-field");
      await field.fill("urgent");
      await field.press("ControlOrMeta+Enter");
      await until(
        "the label added and the turn Claude's",
        async () =>
          ((await elementOf("saisie-label", id))?.labels ?? []).includes("urgent") &&
          (await handedOver("saisie-label")()),
      );
    } finally {
      await agent("board rm saisie-label");
      await leftBoard("saisie-label");
    }
  });

  test("in a card's detail, it saves the detail alone: the chord is the detail's own", async () => {
    const id = await boardWith("saisie-detail");
    let passes = 0;
    const watch = (request: { postData(): string | null }): void => {
      if (request.postData()?.includes('"kind":"pass"')) passes++;
    };
    page.on("request", watch);
    try {
      await card(id).focus();
      await page.keyboard.press("e");
      const field = page.locator("textarea.card-panel-editor");
      await field.waitFor({ state: "visible" });
      await field.fill("Une règle");
      await field.press("ControlOrMeta+Enter");
      await until(
        "the detail saved",
        async () => (await elementOf("saisie-detail", id))?.detail === "Une règle",
      );
      // A hand-over the detail asked for would leave before the one the title asks for next: one alone left.
      await card(id).dblclick();
      await page.locator("textarea.card-editor").press("ControlOrMeta+Enter");
      await until("the title's hand-over", handedOver("saisie-detail"));
      expect(passes).toBe(1);
    } finally {
      page.off("request", watch);
      await agent("board rm saisie-detail");
      await leftBoard("saisie-detail");
    }
  });
});

describe("every open note of a board closed at once (T618)", () => {
  test("Resolve all closes the board's open threads, says how many, and one Undo opens them again", async () => {
    await agent(
      'board new "Archive" --id archive-notes --format kanban\nadd task "Vieille" --lane done --alias v\nnote "Une" --on @v\nnote "Deux"\nnote "Trois" --alias trois\nresolve @trois',
    );
    const open = async () =>
      ((await workspace()).boards.find((b) => b.id === "archive-notes")?.notes ?? [])
        .filter((n) => !n.resolved)
        .map((n) => n.text);
    try {
      await page.locator(".board-picker select").selectOption("archive-notes");
      await page.locator("#tab-notes").click();
      // An answer typed and not sent goes first, in the same gesture: nothing typed is lost.
      await page.locator(".notes .thread-reply [name^=reply-]").first().fill("Réglé");
      await page.locator(".notes button.resolve-all", { hasText: "Resolve all 2" }).click();
      await until("no thread left open", async () => (await open()).length === 0);
      const texts = ((await workspace()).boards.find((b) => b.id === "archive-notes")?.notes ?? []).map(
        (n) => n.text,
      );
      expect(texts).toContain("Réglé");
      await page.locator(".toast", { hasText: "2 threads resolved: Undo opens them again" }).waitFor();
      await page.locator(".notes button.resolve-all").waitFor({ state: "detached" });
      await page.locator(".undo button").first().click();
      await until(
        "both open again, the answer gone with them",
        async () => (await open()).join() === "Une,Deux",
      );
    } finally {
      await agent("board rm archive-notes");
      await leftBoard("archive-notes");
    }
  });
});

describe("a long detail written in the panel (T628)", () => {
  test("scrolls with the panel alone, and the end typed stays in sight", async () => {
    const long = Array.from({ length: 60 }, (_, i) => `Ligne ${i + 1} du détail`).join("\\n");
    const [id] = await agent(
      `board new "Long" --id long-detail --format kanban\nadd task "Long" --lane todo --detail "${long}"`,
    );
    try {
      await page.locator(".board-picker select").selectOption("long-detail");
      await card(id ?? "").focus();
      await page.keyboard.press("i");
      await page.keyboard.press("e");
      const field = page.locator("textarea.card-panel-editor");
      await field.waitFor({ state: "visible" });
      // The field holds its words whole: no bar of its own beside the panel's.
      expect(await field.evaluate((f) => f.scrollHeight - f.clientHeight)).toBeLessThanOrEqual(1);
      expect(await page.locator(".card-panel").evaluate((p) => p.scrollHeight > p.clientHeight)).toBe(true);
      // At the end of the words, where a long detail goes on.
      await field.evaluate((f) => {
        const text = f as HTMLTextAreaElement;
        text.setSelectionRange(text.value.length, text.value.length);
      });
      await page.keyboard.type("\nLa fin");
      const panel = page.locator(".card-panel");
      const [fieldBox, panelBox] = await Promise.all([field.boundingBox(), panel.boundingBox()]);
      if (!fieldBox || !panelBox) throw new Error("the field or its panel is not drawn");
      // The field's last line, where the caret is, lies inside the panel's view.
      const end = fieldBox.y + fieldBox.height;
      expect(end).toBeLessThanOrEqual(panelBox.y + panelBox.height + 24);
      expect(end).toBeGreaterThan(panelBox.y);

      // Typed in the middle, on a line in sight, a letter leaves the panel where it was: the field folded to be
      // measured moves nothing.
      const before = await field.evaluate((f) => {
        const text = f as HTMLTextAreaElement;
        const middle = text.value.indexOf("Ligne 30");
        text.setSelectionRange(middle, middle);
        const p = text.closest(".card-panel") as HTMLElement;
        const lineY = text.offsetTop + (text.offsetHeight * 29) / text.value.split("\n").length;
        p.scrollTop = lineY - p.clientHeight / 2;
        return p.scrollTop;
      });
      await page.keyboard.type("x");
      expect(Math.abs((await panel.evaluate((p) => p.scrollTop)) - before)).toBeLessThanOrEqual(2);
      await page.keyboard.press("Escape");
    } finally {
      await agent("board rm long-detail");
      await leftBoard("long-detail");
    }
  });
});

describe("a story chosen again takes its tasks (T636)", () => {
  const BOARD = "story-taches";
  const bar = () => page.locator(".chosen-bar");
  const says = async (): Promise<string> =>
    (await bar().isVisible()) ? ((await bar().textContent()) ?? "") : "";

  test("a click again adds its tasks, once more lets them go, and a choice of several makes it a first click", async () => {
    const [story, , , other] = await agent(
      `board new "Story" --id ${BOARD} --format kanban\nadd story "Commander" --lane todo --alias s\nadd task "Payer" --from @s\nadd task "Livrer" --from @s\nadd story "Autre" --lane todo`,
    );
    try {
      await page.locator(".board-picker select").selectOption(BOARD);
      await card(story ?? "").click();
      expect(await says()).toBe("");
      // Again, not a double-click: its two tasks join it.
      await card(story ?? "").click();
      await until("the story and its tasks chosen", async () => (await says()).includes("3 cards chosen"));
      // Once more: the tasks go, the story stays chosen.
      await card(story ?? "").click();
      await bar().waitFor({ state: "hidden" });
      expect(
        await page.evaluate(() => document.querySelector("g.card.is-selected")?.getAttribute("data-id")),
      ).toBe(story);
      // Several chosen, another story among them: a click on the story is a first click, it alone.
      await card(other ?? "").click({ modifiers: ["Shift"] });
      await until("two chosen", async () => (await says()).includes("2 cards chosen"));
      await card(story ?? "").click();
      await bar().waitFor({ state: "hidden" });
      // A double-click names the card, and takes no task: chosen before it, or by its first click.
      for (let i = 0; i < 2; i++) {
        await card(story ?? "").dblclick();
        await page.locator("textarea.card-editor").waitFor();
        await page.keyboard.press("Escape");
        await page.locator("textarea.card-editor").waitFor({ state: "hidden" });
        await page.waitForTimeout(300);
        expect(await page.locator("g.card.is-also").count()).toBe(0);
        expect(await says()).toBe("");
        await page.keyboard.press("Escape");
        await until("nothing chosen", async () => (await page.locator("g.card.is-selected").count()) === 0);
      }
    } finally {
      await agent(`board rm ${BOARD}`);
      await leftBoard(BOARD);
    }
  });

  test("Space again does the same from the keyboard", async () => {
    const [story] = await agent(
      `board new "Story" --id ${BOARD} --format kanban\nadd story "Commander" --lane todo --alias s\nadd task "Payer" --from @s\nadd task "Livrer" --from @s`,
    );
    try {
      await page.locator(".board-picker select").selectOption(BOARD);
      await card(story ?? "").focus();
      await page.keyboard.press(" ");
      expect(await says()).toBe("");
      await page.keyboard.press(" ");
      await until("the story and its tasks chosen", async () => (await says()).includes("3 cards chosen"));
      await page.keyboard.press(" ");
      await bar().waitFor({ state: "hidden" });
    } finally {
      await agent(`board rm ${BOARD}`);
      await leftBoard(BOARD);
    }
  });
});

describe("a card a session moves glides softly and says it arrived (T614)", () => {
  const BOARD = "doux-t614";
  /** What runs on the card and its halo: each animation's properties, and the card's own transition. */
  const motion = (id: string) =>
    card(id).evaluate((g) => ({
      glide: Number.parseFloat(getComputedStyle(g).transitionDuration) || 0,
      halo: (g.querySelector(".card-halo")?.getAnimations() ?? []).map((a) =>
        ((a as CSSAnimation).effect as KeyframeEffect)
          .getKeyframes()
          .flatMap((k) =>
            Object.keys(k).filter((p) => !["offset", "easing", "composite", "computedOffset"].includes(p)),
          ),
      ),
    }));

  test("Claude's move takes longer and lights a halo that fades, in transform and opacity alone; the human's does not", async () => {
    const [moved, mine] = await agent(
      `board new "Doux" --format kanban --id ${BOARD}\nadd task "Glisse" --lane todo\nadd task "Mienne" --lane todo`,
    );
    try {
      await page.locator(".board-picker select").selectOption(BOARD);
      await card(mine ?? "").waitFor();
      // A card taken to another column changes group, and glides by the page's own animation: hear its length.
      await page.evaluate(() => {
        const glides: Record<string, number> = {};
        (window as unknown as { glides: Record<string, number> }).glides = glides;
        const animate = Element.prototype.animate;
        Element.prototype.animate = function (this: Element, frames, options) {
          if (this.matches("g.card"))
            glides[this.getAttribute("data-id") ?? ""] = Number(
              (options as KeyframeAnimationOptions)?.duration ?? 0,
            );
          return animate.call(this, frames, options);
        };
      });
      await agent(`move ${moved} --lane doing`, BOARD);
      await until("marked as a session's", async () =>
        ((await card(moved ?? "").getAttribute("class")) ?? "").includes("by-session"),
      );
      const claude = await motion(moved ?? "");
      expect(claude.glide).toBeGreaterThanOrEqual(0.5);
      // The card Claude took there glides long; the one that moves up in its place keeps the short glide.
      const glides = await page.evaluate(
        () => (window as unknown as { glides: Record<string, number> }).glides,
      );
      expect(glides[moved ?? ""]).toBeGreaterThanOrEqual(500);
      expect(glides[mine ?? ""] ?? 260).toBeLessThan(500);
      expect(claude.halo.length).toBe(1);
      expect([...new Set(claude.halo.flat())]).toEqual(["opacity"]);
      // Moved again while its halo still shows: the halo lights anew, from its start.
      const haloAt = (id: string) =>
        card(id).evaluate((g) =>
          Number(g.querySelector(".card-halo")?.getAnimations()[0]?.currentTime ?? 9999),
        );
      await until("the halo well on its way", async () => (await haloAt(moved ?? "")) > 900);
      await agent(`move ${moved} --lane todo`, BOARD);
      await until("the halo lit anew", async () => (await haloAt(moved ?? "")) < 700);
      // Renamed, not moved: the card pulses as before, no long glide, no halo.
      await agent(`rename ${mine} "Renommée"`, BOARD);
      await until("renamed", async () => ((await card(mine ?? "").textContent()) ?? "").includes("Renommée"));
      expect(await card(mine ?? "").getAttribute("class")).not.toContain("by-session");
      await card(mine ?? "").click();
      await page.keyboard.press("Shift+ArrowRight");
      await until("the human's card moved", async () =>
        ((await card(mine ?? "").getAttribute("class")) ?? "").includes("is-fresh"),
      );
      const human = await motion(mine ?? "");
      expect(human.glide).toBeLessThan(0.5);
      expect(human.halo.length).toBe(0);
    } finally {
      await page.keyboard.press("Escape");
      await agent(`board rm ${BOARD}`);
      await leftBoard(BOARD);
    }
  });

  test("with reduced motion, the card goes at once and the halo alone says it", async () => {
    const [moved] = await agent(
      `board new "Doux" --format kanban --id ${BOARD}\nadd task "Glisse" --lane todo`,
    );
    await page.emulateMedia({ reducedMotion: "reduce" });
    try {
      await page.locator(".board-picker select").selectOption(BOARD);
      await card(moved ?? "").waitFor();
      await agent(`move ${moved} --lane doing`, BOARD);
      await until("marked as a session's", async () =>
        ((await card(moved ?? "").getAttribute("class")) ?? "").includes("by-session"),
      );
      const claude = await motion(moved ?? "");
      expect(claude.glide).toBe(0);
      expect(claude.halo.length).toBe(1);
    } finally {
      await page.emulateMedia({ reducedMotion: null });
      await agent(`board rm ${BOARD}`);
      await leftBoard(BOARD);
    }
  });
});

describe("a version of a story map in focus (S503)", () => {
  test("◎ under its name folds the other versions and the empty activities; again, the folds as they were; H then F too", async () => {
    const BOARD = "focus-s503";
    const ids = await agent(
      `board new "Focus" --format story-map --id ${BOARD}\nslice add "Lot 1"\nslice add "Lot 2"\nadd activity "Chercher" --col 1\nadd activity "Payer" --col 2\nadd activity "Livrer" --col 3\nadd step "Taper" --col 1\nadd step "Régler" --col 2\nadd step "Poster" --col 3\nadd story "Par nom" --col 1 --lane lane-1\nadd story "Par carte" --col 2 --lane lane-2\nadd story "Plus tard" --col 3`,
    );
    const [first, payer, livrer] = ids.slice(2, 5);
    const [mine] = ids.slice(8);
    const folded = (id: string) => page.locator(`.is-folded [data-fold="${id}"]`).first();
    const isFolded = async (id: string) => (await folded(id).count()) > 0;
    const focus = page.locator('.lane-focus[data-version-focus="lane-1"]');
    try {
      await page.locator(".board-picker select").selectOption(BOARD);
      await card(mine ?? "").waitFor();
      // Lot 2 folded by the reader before: the folds the focus will give back.
      await page.locator('.lane-fold[data-fold="lane-2"]').click();
      await folded("lane-2").waitFor();
      // ◎ stands under the name, clear of it and of the chevron.
      const [name, button] = [
        await page.locator('text.slice-label[data-lane="lane-1"]').boundingBox(),
        await focus.boundingBox(),
      ];
      if (!name || !button) throw new Error("drawn");
      expect(button.y - (name.y + name.height)).toBeGreaterThanOrEqual(8);
      expect(await focus.getAttribute("aria-pressed")).toBe("false");
      await focus.click();
      await until("the rest folded", async () =>
        (await Promise.all(["lane-2", "to-sort", payer ?? "", livrer ?? ""].map(isFolded))).every(Boolean),
      );
      expect(await isFolded(first ?? "")).toBe(false);
      expect(await focus.getAttribute("aria-pressed")).toBe("true");
      await focus.click();
      await until(
        "the folds as they were",
        async () => !(await isFolded("to-sort")) && !(await isFolded(payer ?? "")),
      );
      expect(await isFolded("lane-2")).toBe(true);
      expect(await focus.getAttribute("aria-pressed")).toBe("false");
      // From a story of the version, by the keyboard.
      await card(mine ?? "").focus();
      await page.keyboard.press("h");
      await page.keyboard.press("f");
      await until("in focus by H then F", async () => (await focus.getAttribute("aria-pressed")) === "true");
      await card(mine ?? "").focus();
      await page.keyboard.press("h");
      await page.keyboard.press("f");
      await until(
        "out of focus by H then F",
        async () => (await focus.getAttribute("aria-pressed")) === "false",
      );
      expect(await isFolded("lane-2")).toBe(true);
      // A click on a story chooses it: it puts no version in focus and folds nothing.
      await card(mine ?? "").click();
      await card(mine ?? "").dispatchEvent("click");
      await page.waitForTimeout(300);
      expect(await isFolded("to-sort")).toBe(false);
      expect(await isFolded(first ?? "")).toBe(false);
      await page.keyboard.press("Escape");
      await page.locator('.band-slice.is-folded rect.lane-bg[data-fold="lane-2"]').click();
    } finally {
      await agent(`board rm ${BOARD}`);
      await leftBoard(BOARD);
    }
  });
});
