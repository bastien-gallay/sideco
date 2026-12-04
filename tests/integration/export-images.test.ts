/**
 * The images of the details leave Sideco with the board (T395): publish copies
 * the files cited into its site, export md writes them beside its file, export
 * html takes them into the page. A file cited but not kept leaves its link as
 * it is, and the terminal is told.
 */
import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportOne, publish } from "../../src/cli/export.ts";
import { dataDir } from "../../src/server/start.ts";
import { table } from "../support.ts";

const KEPT = `${"a".repeat(64)}.png`;
const LOST = `${"b".repeat(64)}.png`;
const BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

let root: string;
let out: string;
let said: string[];
let quiet: ReturnType<typeof spyOn>[];

const args = (positional: string[], flags: Record<string, string>) => ({
  positional,
  flags: new Map(Object.entries(flags)),
});

const board = () =>
  table(`
board new "Captures" --format kanban --id captures
add task "Avec une image" --lane todo --detail "Voir ![écran](files/${KEPT}) puis ![perdu](files/${LOST})."
`).ws;

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "sideco-images-")));
  out = join(root, "out");
  mkdirSync(join(dataDir(root), "files"), { recursive: true });
  writeFileSync(join(dataDir(root), "files", KEPT), BYTES);
  said = [];
  quiet = [
    spyOn(console, "error").mockImplementation((...words: unknown[]) => void said.push(words.join(" "))),
    spyOn(console, "log").mockImplementation(() => {}),
  ];
});

afterEach(() => {
  for (const spy of quiet) spy.mockRestore();
  rmSync(root, { recursive: true, force: true });
});

describe("images in publish and export (T395)", () => {
  test("export md writes the files cited beside its file, under files/", async () => {
    mkdirSync(out);
    await exportOne(root, board(), args(["captures"], { format: "md", out: join(out, "captures.md") }), "en");
    expect(readFileSync(join(out, "files", KEPT))).toEqual(BYTES);
    expect(readFileSync(join(out, "captures.md"), "utf8")).toContain(`![écran](files/${KEPT})`);
    expect(existsSync(join(out, "files", LOST))).toBe(false);
    expect(said.join("\n")).toContain(`files/${LOST}`);
  });

  test("export html takes them into the page: one file; one not kept keeps its link", async () => {
    mkdirSync(out);
    await exportOne(
      root,
      board(),
      args(["captures"], { format: "html", out: join(out, "captures.html") }),
      "en",
    );
    const html = readFileSync(join(out, "captures.html"), "utf8");
    expect(html).toContain(`<img alt="écran" src="data:image/png;base64,${BYTES.toString("base64")}">`);
    expect(html).toContain(`![perdu](files/${LOST})`);
    expect(existsSync(join(out, "files"))).toBe(false);
    expect(said.join("\n")).toContain(`files/${LOST}`);
  });

  test("publish copies them into its site, where its pages show them by their path", async () => {
    await publish(root, board(), args([], { out }), "en");
    expect(readFileSync(join(out, "files", KEPT))).toEqual(BYTES);
    const page = readFileSync(join(out, "captures.html"), "utf8");
    expect(page).toContain(`<img alt="écran" src="files/${KEPT}">`);
    expect(page).toContain(`![perdu](files/${LOST})`);
    expect(said.join("\n")).toContain(`files/${LOST}`);
  });
});
