import { expect, test } from "bun:test";
import { filesAt } from "../../src/domain/files-at.ts";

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
