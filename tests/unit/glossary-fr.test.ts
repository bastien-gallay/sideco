/**
 * The French page and guide speak the words of the glossary (docs/coding-standards.md): a label is an
 * « étiquette » (T382). The command `sideco label` keeps its name, as the glossary's last column says.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { WORDS as CHOSEN } from "../../src/web/chosen-words.ts";
import { MESSAGES } from "../../src/web/messages.ts";
import { withMoreKeys } from "../../src/web/more-keys.ts";

const SAYS_LABEL = /\blabels?\b/i;

/** Every text a dictionary says: its strings, and what its functions say of a sample. */
function texts(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "function") {
    try {
      return texts(value("x", 2, "y"));
    } catch {
      return [];
    }
  }
  if (Array.isArray(value)) return value.flatMap(texts);
  if (value && typeof value === "object") return Object.values(value).flatMap(texts);
  return [];
}

describe("the French words of a label", () => {
  test("the French page says étiquette, never label", () => {
    const rows = (["timeline", "lanes", "kanban", "grid", "graph"] as const).flatMap((how) =>
      withMoreKeys(MESSAGES.fr.shortcutList(how, true), "fr", how === "kanban", how !== "graph").flat(),
    );
    const said = [...texts(MESSAGES.fr), ...rows, ...texts(CHOSEN.fr)];
    expect(said.filter((text) => SAYS_LABEL.test(text))).toEqual([]);
    expect(said.some((text) => /étiquette/i.test(text))).toBe(true);
  });

  test("the French guide says étiquette, outside the commands and the page's English names", () => {
    let fenced = false;
    const prose = readFileSync("docs/guide.fr.md", "utf8")
      .split("\n")
      .filter((line) => {
        if (line.startsWith("```")) fenced = !fenced;
        return !fenced && !line.startsWith("```");
      })
      .map((line) => line.replace(/`[^`]*`/g, "").replace(/«[^»]*»/g, ""));
    expect(prose.filter((line) => SAYS_LABEL.test(line))).toEqual([]);
  });
});
