import { describe, expect, test } from "bun:test";
import { filesAt, filesIn } from "../../src/domain/files-at.ts";

const HASH = "ab".repeat(32);

test("an image cited by a detail is read where the workspace keeps it (T345)", () => {
  expect(
    filesAt(`T1 task "Écran" — Voici ![](files/${HASH}.png) et ![x](files/${HASH}.jpg)`, "/repo/.sideco"),
  ).toBe(
    `T1 task "Écran" — Voici ![](/repo/.sideco/files/${HASH}.png) et ![x](/repo/.sideco/files/${HASH}.jpg)`,
  );
  expect(filesAt("[guide](docs/files/a.md) ![x](https://e.org/a.png)", "/d")).toBe(
    "[guide](docs/files/a.md) ![x](https://e.org/a.png)",
  );
});

test("a data folder with a space in its path is written whole (T345)", () => {
  expect(filesAt(`![](files/${HASH}.gif)`, "/Users/b/My Projects/.sideco")).toBe(
    `![](</Users/b/My Projects/.sideco/files/${HASH}.gif>)`,
  );
});

describe("an image cited at its path under the data folder is written back as the page cites it (T422)", () => {
  test("its absolute path comes back to files/<name>, whole or between brackets", () => {
    expect(
      filesIn(
        `Voir ![](/repo/.sideco/files/${HASH}.png) et ![x](/repo/.sideco/files/${HASH}.jpg)`,
        "/repo/.sideco",
      ),
    ).toBe(`Voir ![](files/${HASH}.png) et ![x](files/${HASH}.jpg)`);
    expect(
      filesIn(`![](</Users/b/My Projects/.sideco/files/${HASH}.gif>)`, "/Users/b/My Projects/.sideco"),
    ).toBe(`![](files/${HASH}.gif)`);
  });

  test("reads back what filesAt wrote, and leaves every other path as it is", () => {
    const text = `![](files/${HASH}.png) [guide](docs/files/a.md) ![](/autre/.sideco/files/${HASH}.png) ![](/repo/.sideco/files/a.png)`;
    expect(filesIn(filesAt(text, "/repo/.sideco"), "/repo/.sideco")).toBe(text);
    expect(filesIn(text, undefined)).toBe(text);
  });
});
