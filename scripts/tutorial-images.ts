#!/usr/bin/env bun
/**
 * The pictures of the tutorial (T606): each board of the coffee shop, demo/seed.sideco, as `sideco export --format
 * svg` draws it, on a white ground so that it reads on GitHub's dark theme and on the site, which is dark only.
 * `bun scripts/tutorial-images.ts` writes them again into docs/img/coffee/, once the seed or the drawing changed.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { exportBoard } from "../src/domain/export/index.ts";
import { table } from "../tests/support.ts";

const ROOT = join(import.meta.dir, "..");
const OUT = join(ROOT, "docs", "img", "coffee");

/** A board's drawing with a white ground under it, the first thing drawn. */
export const onWhite = (svg: string): string =>
  svg.replace(/(<svg\b[^>]*>)/, '$1\n<rect width="100%" height="100%" fill="#FFFFFF"/>');

if (import.meta.main) {
  const { ws } = table(readFileSync(join(ROOT, "demo", "seed.sideco"), "utf8"));
  mkdirSync(OUT, { recursive: true });
  ws.boards.forEach((board, i) =>
    writeFileSync(join(OUT, `${i + 1}-${board.id}.svg`), onWhite(exportBoard(board, "svg", { exportedAt: "", colours: ws.colours }))),
  );
  console.log(`wrote ${ws.boards.length} pictures to ${OUT}`);
}
