/**
 * The coffee shop in a real browser (T603, S473): the batch of examples/ written by the agent on a companion of
 * its own, then each of its boards opened, every card drawn and nothing said wrong. The seed of the demo will be
 * this project (N664): here it cannot rot unseen.
 *
 * Needs a local port and Chrome: run it outside the sandbox (`bun run test:e2e`).
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, type Page } from "playwright-core";
import { parseBatch } from "../../src/cli/argv.ts";
import { initRoot } from "../../src/cli/client.ts";
import { FORMATS } from "../../src/domain/formats.ts";
import { membersOf } from "../../src/domain/groups.ts";
import type { Board } from "../../src/domain/model.ts";
import type { Workspace } from "../../src/domain/workspace.ts";
import { type Running, start } from "../../src/server/start.ts";

setDefaultTimeout(20_000);

const SEED = readFileSync(join(import.meta.dir, "..", "..", "examples", "coffee-shop.sideco"), "utf8");

let root: string;
let running: Running;
let browser: Browser;
let page: Page;
let boards: Board[];
const problems: string[] = [];

beforeAll(async () => {
  root = initRoot(realpathSync(mkdtempSync(join(tmpdir(), "sideco-coffee-"))));
  running = await start(root, 0, { openFile: async () => true });
  const response = await fetch(`${running.url}/api/commands`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ actor: "agent", session: "s1", commands: parseBatch(SEED, undefined) }),
  });
  if (!response.ok) throw new Error(`the coffee shop was refused: ${await response.text()}`);
  boards = ((await (await fetch(`${running.url}/api/workspace`)).json()) as Workspace).boards;
  browser = await chromium.launch({ channel: "chrome", headless: true });
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(4000);
  // The first steps and the guides' tags lie over a board: seen already, as by a visitor who came before.
  await page.addInitScript(() => localStorage.setItem("sideco.welcomed", "1"));
  await page.addInitScript(
    (ids) => localStorage.setItem("sideco.guides-seen", JSON.stringify(ids)),
    FORMATS.map((format) => format.id),
  );
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`console: ${message.text()}`);
  });
}, 30_000);

afterAll(async () => {
  await browser?.close();
  running?.stop();
  rmSync(root, { recursive: true, force: true });
});

/** The cards a board shows: of a pile of points that say the same, the one on top. */
function shown(board: Board): string[] {
  return board.elements
    .filter((e) => e.group === undefined || membersOf(board, e.group)[0]?.id === e.id)
    .map((e) => e.id);
}

test("the coffee shop's eight boards are written", () => {
  expect(boards.length).toBe(8);
});

test("each board of the coffee shop opens with every card drawn, and nothing said wrong", async () => {
  for (const board of boards) {
    await page.goto(`${running.url}/#/b/${board.id}`);
    await page.locator(".board-title", { hasText: board.title }).first().waitFor();
    for (const id of shown(board)) await page.locator(`g.card[data-id="${id}"]`).first().waitFor();
    expect({ board: board.id, problems }).toEqual({ board: board.id, problems: [] });
  }
});
