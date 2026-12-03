import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MAX_IMAGE_BYTES } from "../../src/domain/files-at.ts";
import { fileAt, imageKind, storeImage } from "../../src/server/files.ts";

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
const GIF = new TextEncoder().encode("GIF89a...");
const WEBP = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "sideco-images-"));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("an image pasted in a detail, kept beside the journal (T345)", () => {
  test("its kind is read from its bytes: PNG, JPEG, GIF, WebP; never SVG nor anything else", () => {
    expect([PNG, JPEG, GIF, WEBP].map(imageKind)).toEqual(["png", "jpg", "gif", "webp"]);
    expect(imageKind(SVG)).toBeUndefined();
    expect(imageKind(new TextEncoder().encode("RIFF\0\0\0\0WAVE"))).toBeUndefined();
    expect(imageKind(new Uint8Array())).toBeUndefined();
  });

  test("kept under its hash, once: the same image twice is one file", () => {
    const first = storeImage(dir, PNG);
    expect(first).toEqual({ path: `files/${sha(PNG)}.png` });
    expect(storeImage(dir, PNG)).toEqual(first);
    expect(readdirSync(join(dir, "files"))).toEqual([`${sha(PNG)}.png`]);
    expect(readFileSync(join(dir, "files", `${sha(PNG)}.png`))).toEqual(Buffer.from(PNG));
  });

  test("refused, and nothing written: too big, or not an image Claude reads", () => {
    const big = new Uint8Array(MAX_IMAGE_BYTES + 1);
    big.set(PNG);
    expect(storeImage(dir, big)).toEqual({ error: "an image is 5 MB at most" });
    expect(storeImage(dir, SVG)).toEqual({ error: "only a PNG, JPEG, GIF or WebP image is kept" });
    expect(existsSync(join(dir, "files", `${sha(big)}.png`))).toBe(false);
    expect(readdirSync(join(dir, "files")).some((f) => f.endsWith(".tmp"))).toBe(false);
  });

  test("read back by its name alone: a name out of the pattern, or a way out, is refused", () => {
    const name = `${sha(PNG)}.png`;
    expect(fileAt(dir, name)).toEqual({ path: join(dir, "files", name), type: "image/png" });
    expect(fileAt(dir, `${sha(JPEG)}.jpg`)).toBeUndefined();
    for (const bad of [
      `../boards.jsonl`,
      `../${name}`,
      `${sha(PNG)}.svg`,
      "x.png",
      `${sha(PNG).toUpperCase()}.png`,
      `a/${name}`,
    ])
      expect(fileAt(dir, bad)).toBeUndefined();
  });
});
