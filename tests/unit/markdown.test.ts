import { describe, expect, test } from "bun:test";
import type { ElementId } from "../../src/domain/ids.ts";
import { parseInline, parseMarkdown } from "../../src/domain/markdown.ts";

describe("a detail read as simple markdown", () => {
  test("plain words are one paragraph, and its lines stay lines", () => {
    expect(parseMarkdown("Paiement par carte.\nVirement refusé.")).toEqual([
      {
        kind: "p",
        lines: [
          [{ kind: "text", text: "Paiement par carte." }],
          [{ kind: "text", text: "Virement refusé." }],
        ],
      },
    ]);
  });

  test("an empty line parts two paragraphs", () => {
    expect(parseMarkdown("Un.\n\nDeux.").map((b) => b.kind)).toEqual(["p", "p"]);
  });

  test("bold, italic and code inside a line", () => {
    expect(parseMarkdown("**Règle** : *jamais* `null`")).toEqual([
      {
        kind: "p",
        lines: [
          [
            { kind: "strong", children: [{ kind: "text", text: "Règle" }] },
            { kind: "text", text: " : " },
            { kind: "em", children: [{ kind: "text", text: "jamais" }] },
            { kind: "text", text: " " },
            { kind: "code", text: "null" },
          ],
        ],
      },
    ]);
  });

  test("a link keeps its words and its address", () => {
    expect(parseMarkdown("Voir [la doc](https://example.org/a?b=1).")[0]).toEqual({
      kind: "p",
      lines: [
        [
          { kind: "text", text: "Voir " },
          { kind: "link", href: "https://example.org/a?b=1", children: [{ kind: "text", text: "la doc" }] },
          { kind: "text", text: "." },
        ],
      ],
    });
  });

  test("a link to anything but the web or a mail stays words", () => {
    expect(parseMarkdown("[clic](javascript:alert(1))")).toEqual([
      { kind: "p", lines: [[{ kind: "text", text: "[clic](javascript:alert(1))" }]] },
    ]);
  });

  test("HTML is shown as written, never read as markup", () => {
    expect(parseMarkdown("<b>gras</b> <img src=x onerror=alert(1)>")).toEqual([
      { kind: "p", lines: [[{ kind: "text", text: "<b>gras</b> <img src=x onerror=alert(1)>" }]] },
    ]);
  });

  test("a list with dashes, and one with numbers", () => {
    expect(parseMarkdown("- un\n- **deux**\n\n1. premier\n2. second")).toEqual([
      {
        kind: "ul",
        items: [
          [{ kind: "text", text: "un" }],
          [{ kind: "strong", children: [{ kind: "text", text: "deux" }] }],
        ],
      },
      {
        kind: "ol",
        start: 1,
        items: [[{ kind: "text", text: "premier" }], [{ kind: "text", text: "second" }]],
      },
    ]);
  });

  test("a list right under a line of text starts its own block", () => {
    expect(parseMarkdown("Étapes :\n* payer\n* livrer").map((b) => b.kind)).toEqual(["p", "ul"]);
  });

  test("a numbered list keeps its first number", () => {
    expect(parseMarkdown("3. trois\n4. quatre")[0]).toMatchObject({ kind: "ol", start: 3 });
  });

  test("a fenced block is code, as written, markup and all", () => {
    expect(parseMarkdown("Avant\n```\nif (a) **b**\n  retrait\n```\nAprès")).toEqual([
      { kind: "p", lines: [[{ kind: "text", text: "Avant" }]] },
      { kind: "pre", text: "if (a) **b**\n  retrait" },
      { kind: "p", lines: [[{ kind: "text", text: "Après" }]] },
    ]);
  });

  test("a fence never closed runs to the end", () => {
    expect(parseMarkdown("```ts\nconst a = 1;")).toEqual([{ kind: "pre", text: "const a = 1;" }]);
  });

  test("a mark never closed stays as typed", () => {
    expect(parseMarkdown("2 * 3 = 6, **presque")).toEqual([
      { kind: "p", lines: [[{ kind: "text", text: "2 * 3 = 6, **presque" }]] },
    ]);
  });

  test("an underscore inside a word is not italic", () => {
    expect(parseMarkdown("snake_case_name")).toEqual([
      { kind: "p", lines: [[{ kind: "text", text: "snake_case_name" }]] },
    ]);
  });

  test("bold inside a link, code inside bold", () => {
    expect(parseMarkdown("**voir `x`**")[0]).toEqual({
      kind: "p",
      lines: [
        [
          {
            kind: "strong",
            children: [
              { kind: "text", text: "voir " },
              { kind: "code", text: "x" },
            ],
          },
        ],
      ],
    });
  });

  test("nothing written, nothing shown", () => {
    expect(parseMarkdown("")).toEqual([]);
    expect(parseMarkdown("\n\n")).toEqual([]);
  });
});

describe("a path of the repository in a detail is a link to the file (T327)", () => {
  const inline = (text: string) => {
    const block = parseMarkdown(text)[0];
    return block?.kind === "p" ? block.lines[0] : undefined;
  };

  test("written bare, with a line or not, the path is the link and its words", () => {
    expect(inline("voir src/domain/minting.ts:55, puis la suite.")).toEqual([
      { kind: "text", text: "voir " },
      {
        kind: "file",
        path: "src/domain/minting.ts:55",
        children: [{ kind: "text", text: "src/domain/minting.ts:55" }],
      },
      { kind: "text", text: ", puis la suite." },
    ]);
    expect(inline("dans docs/guide.fr.md.")).toEqual([
      { kind: "text", text: "dans " },
      { kind: "file", path: "docs/guide.fr.md", children: [{ kind: "text", text: "docs/guide.fr.md" }] },
      { kind: "text", text: "." },
    ]);
  });

  test("in code, the name alone is enough; the code stays code", () => {
    expect(inline("`board-view.ts`")).toEqual([
      { kind: "file", path: "board-view.ts", children: [{ kind: "code", text: "board-view.ts" }] },
    ]);
    expect(inline("`null`")).toEqual([{ kind: "code", text: "null" }]);
  });

  test("a markdown link to a relative path opens the file; one going up or absolute stays words", () => {
    expect(inline("[la règle](src/domain/minting.ts:55)")).toEqual([
      { kind: "file", path: "src/domain/minting.ts:55", children: [{ kind: "text", text: "la règle" }] },
    ]);
    expect(inline("[le guide](README.md:12)")).toEqual([
      { kind: "file", path: "README.md:12", children: [{ kind: "text", text: "le guide" }] },
    ]);
    expect(inline("[x](mailto:a@b.fr)")?.[0]?.kind).toBe("link");
    expect(inline("[x](../secret.txt)")).toEqual([{ kind: "text", text: "[x](../secret.txt)" }]);
    expect(inline("[x](/etc/hosts)")).toEqual([{ kind: "text", text: "[x](/etc/hosts)" }]);
  });

  test("words with a dot or a slash are not paths: e.g., et/ou, 1/2.5, an address", () => {
    expect(inline("e.g. et/ou 1/2.5 v1.2")?.every((i) => i.kind === "text")).toBe(true);
    expect(inline("https://example.org/a.md")?.some((i) => i.kind === "file")).toBe(false);
  });
});

describe("a card cited by #ID (T343)", () => {
  test("#ID is a card, from the start of a word to its end", () => {
    expect(parseInline("Voir #T343, puis #S1.")).toEqual([
      { kind: "text", text: "Voir " },
      { kind: "card", id: "T343" as ElementId },
      { kind: "text", text: ", puis " },
      { kind: "card", id: "S1" as ElementId },
      { kind: "text", text: "." },
    ]);
  });

  test("never a bare id, nor # inside a word or before what is not an id", () => {
    for (const text of ["F42 et L3", "a#T1", "#T1b", "#t1", "#T0", "# T1", "#1"])
      expect(parseInline(text)).toEqual([{ kind: "text", text }]);
  });

  test("in code it stays code", () => {
    expect(parseInline("`#T1`")).toEqual([{ kind: "code", text: "#T1" }]);
  });

  test("#N253 is a note, cited as a card is (T432)", () => {
    expect(parseInline("Vu en #N253.")).toEqual([
      { kind: "text", text: "Vu en " },
      { kind: "card", id: "N253" },
      { kind: "text", text: "." },
    ]);
    for (const text of ["#N0", "#N12x", "N253"]) expect(parseInline(text)).toEqual([{ kind: "text", text }]);
  });
});

describe("an image kept beside the journal, in a detail (T345)", () => {
  const HASH = "0123456789abcdef".repeat(4);

  test("![words](files/<hash>.<kind>) is the image, its words its text", () => {
    expect(parseInline(`Voici ![l'écran](files/${HASH}.png) :`)).toEqual([
      { kind: "text", text: "Voici " },
      { kind: "image", src: `files/${HASH}.png`, alt: "l'écran" },
      { kind: "text", text: " :" },
    ]);
    expect(parseInline(`![](files/${HASH}.webp)`)).toEqual([
      { kind: "image", src: `files/${HASH}.webp`, alt: "" },
    ]);
  });

  test("never an image from the web, nor a path the companion does not give", () => {
    for (const text of [
      "![x](https://example.org/a.png)",
      `![x](files/${HASH}.svg)`,
      `![x](files/../${HASH}.png)`,
      "![x](files/abc.png)",
      `![x](/files/${HASH}.png)`,
    ])
      expect(parseInline(text).some((i) => i.kind === "image")).toBe(false);
  });
});
