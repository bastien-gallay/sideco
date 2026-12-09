/**
 * The pictures of sideco.dev (T506): the boards at the size the site shows them,
 * twice as sharp, so a card reads there as it does in the page. The README's
 * pictures fit a whole board in a column; these crop the board to where it starts.
 * Called by scripts/screenshots.ts, on the boards it has just written.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Browser, Page } from "playwright-core";

/** The stage of the workshops on the site, in CSS pixels: what it shows 1:1. site/style.css holds its height (.ws__frame). */
export const STAGE = { width: 740, height: 440 };
/** The workshops the site switches between, by board id. */
export const WORKSHOPS = ["ordering", "payment", "sprint", "journey", "retro", "next", "shop"];
/** The picture of the hero on a phone: one card, its thread, and the turn handed back. */
const PHONE = { width: 360, card: "Bank agrees?" };

type Box = { x: number; y: number; width: number; height: number };
/** Every picture is taken twice, in each theme: the dark take carries -dark in its name. */
export const SCHEMES = ["light", "dark"] as const;
export type Scheme = (typeof SCHEMES)[number];
export const suffix = (scheme: Scheme) => (scheme === "dark" ? "-dark" : "");
/** How a script opens a page of its browser: past the welcome, as the README's pictures are taken. */
export type NewPage = (options: Parameters<Browser["newPage"]>[0]) => Promise<Page>;

const named = (name: string, scheme: Scheme) => `${name}${suffix(scheme)}.png`;

/** The board on screen and each of its cards. */
async function boxes(page: Page): Promise<{ board: Box; cards: Box[] }> {
  const box = (r: DOMRect) => ({ x: r.x, y: r.y, width: r.width, height: r.height });
  const board = box(await page.locator("svg.sideco-board").first().evaluate((svg) => svg.getBoundingClientRect()));
  const cards = await page.locator("g.card").evaluateAll((all) =>
    all.map((card) => card.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height })),
  );
  return { board, cards };
}

/**
 * The stage's window on a board, from its top left corner, headers of lanes and columns
 * included. Along each axis it ends at the furthest cut no card crosses: past a card and
 * its margin, or just before one; a board smaller than the stage gives a smaller picture.
 * A card larger than the stage alone is cut, at the stage's edge.
 */
export function windowOn(cards: Box[], board: Box, room = 28): Box {
  const along = (spans: [number, number][], from: number, stage: number) => {
    const limit = from + stage;
    const crosses = (cut: number) => spans.some(([start, end]) => start < cut && cut < end);
    const cuts = spans.flatMap(([start, end]) => [end + room, start - 1]);
    const clean = cuts.filter((cut) => cut > from && cut <= limit && !crosses(cut));
    const furthest = Math.max(...clean);
    return (Number.isFinite(furthest) ? Math.min(furthest, limit) : limit) - from;
  };
  const width = along(cards.map((c) => [c.x, c.x + c.width]), board.x, STAGE.width);
  const height = along(cards.map((c) => [c.y, c.y + c.height]), board.y, STAGE.height);
  return { x: board.x, y: board.y, width, height };
}

async function open(page: Page, url: string, board: string): Promise<void> {
  await page.goto(`${url}/#/b/${board}`);
  await page.locator("g.card").first().waitFor();
  await Bun.sleep(800); // the cards glide to their place
}

/** One picture a workshop, the board alone: under 1100 px the page folds its two panels. */
async function workshops(newPage: NewPage, url: string, out: string, scheme: Scheme): Promise<void> {
  const page = await newPage({ viewport: { width: 1090, height: 900 }, deviceScaleFactor: 2, colorScheme: scheme });
  for (const board of WORKSHOPS) {
    await open(page, url, board);
    const path = join(out, named(`ws-${board}`, scheme));
    const { board: ground, cards } = await boxes(page);
    await page.screenshot({ path, clip: windowOn(cards, ground) });
    console.log(path);
  }
  await page.close();
}

const dataUrl = (png: Buffer) => `data:image/png;base64,${png.toString("base64")}`;
/** A piece of the page, as a data URL. */
const piece = async (page: Page, selector: string) => dataUrl(await page.locator(selector).first().screenshot());

/** The hero on a phone: the card Claude asks about, the thread where you answered, and the button that hands the turn back. */
async function phone(newPage: NewPage, url: string, out: string, scheme: Scheme): Promise<void> {
  const sharp = await newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: scheme });
  await open(sharp, url, "payment");
  await sharp.locator("#tab-notes").click();
  await Bun.sleep(400);
  const card = await sharp.locator("g.card", { hasText: PHONE.card }).first().boundingBox();
  if (!card) throw new Error(`no card named ${PHONE.card}`);
  const room = 18;
  const around = { x: card.x - room, y: card.y - room, width: card.width + 2 * room, height: card.height + 2 * room };
  const [shot, thread, turn] = [dataUrl(await sharp.screenshot({ clip: around })), await piece(sharp, ".thread"), await piece(sharp, ".turn form.pass")];
  const ground = await sharp.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await sharp.close();
  const page = await newPage({ viewport: { width: PHONE.width, height: 800 }, deviceScaleFactor: 2 });
  await page.setContent(`<!doctype html><style>
    body { margin: 0; background: ${ground}; }
    main { width: ${PHONE.width}px; padding: 14px; box-sizing: border-box; display: grid; gap: 12px; justify-items: center; }
    img { max-width: 100%; }
  </style><main><img src="${shot}"><img src="${thread}"><img src="${turn}"></main>`);
  // Each piece was taken twice as sharp: shown at its size in the page.
  await page.$$eval("img", (imgs) =>
    Promise.all(imgs.map(async (img) => {
      await img.decode();
      img.style.width = `${img.naturalWidth / 2}px`;
    })),
  );
  const path = join(out, named("sideco-card-thread", scheme));
  await page.locator("main").screenshot({ path });
  console.log(path);
  await page.close();
}

export async function sitePictures(newPage: NewPage, url: string, out: string): Promise<void> {
  mkdirSync(out, { recursive: true });
  for (const scheme of SCHEMES) {
    await workshops(newPage, url, out, scheme);
    await phone(newPage, url, out, scheme);
  }
}
