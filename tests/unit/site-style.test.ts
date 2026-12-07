/**
 * sideco.dev's corners (T511, S465): every radius is one of the scale DESIGN.md names,
 * and the stylesheet holds that scale at the same values.
 */
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SITE = join(import.meta.dir, "..", "..", "site");
const read = (file: string) => readFileSync(join(SITE, file), "utf8");

test("every radius of the site's styles is one of its scale, none at all, or a circle", () => {
  for (const sheet of ["style.css", "docs.css"]) {
    const radii = [...read(sheet).matchAll(/border-radius:\s*([^;]+);/g)].map((m) => m[1]);
    expect(radii.length).toBeGreaterThan(0);
    for (const radius of radii)
      expect(`${sheet}: ${radius}`).toMatch(/: (var\(--radius-(xs|inset|sm|md|lg)\)|0|50%)$/);
  }
});

test("the stylesheet's radius scale is DESIGN.md's", () => {
  const block = read("DESIGN.md").match(/^rounded:\n((?: {2}.+\n)+)/m)?.[1] ?? "";
  const design = Object.fromEntries([...block.matchAll(/^ {2}(\w+): "([^"]+)"/gm)].map((m) => [m[1], m[2]]));
  const css = Object.fromEntries(
    [...read("style.css").matchAll(/--radius-(\w+): ([^;]+);/g)].map((m) => [m[1], m[2]]),
  );
  expect(Object.keys(design).length).toBe(5);
  expect(css).toEqual(design);
});
