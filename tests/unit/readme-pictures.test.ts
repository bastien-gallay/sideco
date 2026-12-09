/**
 * The README shows the pictures its scripts write, each in both themes, so that they are taken again with the page
 * they show (T624): a picture made by hand, or one a script no longer writes, is named here. The README only: the
 * guides' pictures are scripts/screenshots.ts's boards.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { README_PICTURES } from "../../scripts/readme-pictures.ts";

/** The pictures the README shows, by src or srcset, under docs/img. */
const shown = [...new Set(readFileSync("README.md", "utf8").match(/docs\/img\/[^\s"')]+/g))]
  .map((path) => path.replace("docs/img/", ""))
  .sort();

describe("the README's pictures", () => {
  test("are the ones its scripts write, in both themes", () => {
    expect(shown).toEqual([...README_PICTURES].sort());
  });

  test("each exist", () => {
    expect(shown.filter((picture) => !existsSync(`docs/img/${picture}`))).toEqual([]);
  });
});
