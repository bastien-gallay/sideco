/**
 * Every picture of the README is made by a script of scripts/, in each theme, so that it is taken again with the
 * page it shows (T624): a picture made by hand, or whose script was renamed, is named here.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const README = readFileSync("README.md", "utf8");
const SCRIPTS = readdirSync("scripts")
  .filter((f) => f.endsWith(".ts"))
  .map((f) => readFileSync(join("scripts", f), "utf8"))
  .join("\n");

/** The pictures the README shows, by src or srcset, under docs/img. */
const pictures = [...new Set(README.match(/docs\/img\/[\w.-]+\.(?:png|gif|jpg|webp)/g))];

/** A script names a picture by its stem, its theme and its extension written apart: `sideco-marks${suffix(scheme)}.png`. */
const stem = (picture: string) => picture.replace(/^docs\/img\//, "").replace(/(-dark)?\.\w+$/, "");

describe("the README's pictures", () => {
  test("are some", () => {
    expect(pictures.length).toBeGreaterThan(0);
  });

  test("each exist, and is named by a script that takes it", () => {
    const missing = pictures.filter((p) => !existsSync(p));
    const unmade = pictures.filter((p) => !new RegExp(`[\`"]${stem(p)}[$.-]`).test(SCRIPTS));
    expect({ missing, unmade }).toEqual({ missing: [], unmade: [] });
  });

  test("each show in both themes", () => {
    const light = pictures.filter((p) => !p.includes("-dark."));
    const unpaired = light.filter((p) => !pictures.includes(p.replace(/(\.\w+)$/, "-dark$1")));
    expect(unpaired).toEqual([]);
  });
});
