/**
 * The guides and the skill speak the words of the glossary (docs/coding-standards.md, T383): a board follows
 * a workshop, not a format; what sits on it is a card, not a post-it or a node; the board is handed over in a
 * turn. The flag `--format` keeps its name, as the glossary's last column says.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { WORDS as UNDO_WORDS } from "../../src/web/undo-words.ts";

/** The prose of a markdown file: its code blocks and its code spans left out. */
function prose(path: string): string[] {
  let fenced = false;
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => {
      if (line.startsWith("```")) fenced = !fenced;
      return !fenced && !line.startsWith("```");
    })
    .map((line) => line.replace(/`[^`]*`/g, ""));
}

describe("the words of the guides", () => {
  test("a table of workshops names its column Workshop, not Format", () => {
    for (const path of ["docs/guide.md", "skills/sideco/SKILL.md"])
      expect(
        prose(path).filter((line) => /^\|.*\| ?Format ?\|/.test(line) || /^\| ?Format ?\|/.test(line)),
      ).toEqual([]);
  });

  test("the French guide says carte and tour, not post-it, nœud or passer la main", () => {
    expect(prose("docs/guide.fr.md").filter((line) => /post-it|nœud|pass(er|e) la main/i.test(line))).toEqual(
      [],
    );
  });

  test("what Undo takes back is a change, not a gesture (T384)", () => {
    // A gesture is what the pointer or the keyboard does; one Undo takes back a whole change.
    const undoGesture = /(dernier|seul|d'autre) geste\b|geste-là|en un geste qu'un/i;
    expect(prose("docs/guide.fr.md").filter((line) => undoGesture.test(line))).toEqual([]);
    for (const words of Object.values(UNDO_WORDS))
      expect(Object.values(words).filter((text) => /\bgestures?\b|\bgestes?\b/i.test(text))).toEqual([]);
  });
});
