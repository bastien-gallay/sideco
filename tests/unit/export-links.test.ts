/**
 * The links of an exported page and of the published site, read in both themes (T695): the page's own choice
 * (S244, --accent-text), so that a link keeps 4.5 to 1 on its background, light and dark.
 */
import { expect, test } from "bun:test";
import { PAGE_STYLE } from "../../src/domain/export/html.ts";
import { contrast } from "../contrast.ts";

/** A variable of the style, in its light :root, or in the dark one under prefers-color-scheme. */
function variable(name: string, theme: "light" | "dark"): string {
  const dark = PAGE_STYLE.indexOf("@media (prefers-color-scheme: dark)");
  const block = theme === "light" ? PAGE_STYLE.slice(0, dark) : PAGE_STYLE.slice(dark);
  const value = new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`).exec(block)?.[1];
  if (!value) throw new Error(`no --${name} in the ${theme} theme`);
  return value;
}

test("a link reads its colour from the theme", () => {
  expect(PAGE_STYLE).toContain("a { color: var(--sideco-link); }");
});

test("a link keeps 4.5 to 1 on its background, light and dark", () => {
  for (const theme of ["light", "dark"] as const) {
    const ratio = contrast(variable("sideco-link", theme), variable("sideco-bg", theme));
    expect({ theme, enough: ratio >= 4.5 }).toEqual({ theme, enough: true });
  }
});
