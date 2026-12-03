/**
 * The images pasted in a detail (T345), kept beside the journal, never in it:
 * `files/<sha256>.<ext>` under the workspace's data folder, written once under
 * the hash of their bytes. What is kept is said in files-at.ts; the kind is read
 * from the bytes, never from what it was sent as.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { IMAGE_NAME, IMAGE_TYPES, type ImageKind, MAX_IMAGE_BYTES, TOO_BIG } from "../domain/files-at.ts";

const NAME = new RegExp(`^${IMAGE_NAME}$`);

/** A reply of the companion's, never kept by a cache. */
const answer = (body: unknown, status = 200): Response =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

const starts = (bytes: Uint8Array, head: readonly number[], at = 0): boolean =>
  head.every((byte, i) => bytes[at + i] === byte);
const ascii = (text: string): number[] => [...text].map((c) => c.charCodeAt(0));

/** The kind its first bytes say, whatever it was sent as. */
export function imageKind(bytes: Uint8Array): ImageKind | undefined {
  if (starts(bytes, [0x89, ...ascii("PNG\r\n\x1a\n")])) return "png";
  if (starts(bytes, [0xff, 0xd8, 0xff])) return "jpg";
  if (starts(bytes, ascii("GIF87a")) || starts(bytes, ascii("GIF89a"))) return "gif";
  if (starts(bytes, ascii("RIFF")) && starts(bytes, ascii("WEBP"), 8)) return "webp";
  return undefined;
}

/** The image kept under `dir`, or why it is not: nothing is written then. */
export function storeImage(dir: string, bytes: Uint8Array): { path: string } | { error: string } {
  if (bytes.length > MAX_IMAGE_BYTES) return { error: TOO_BIG };
  const kind = imageKind(bytes);
  if (!kind) return { error: "only a PNG, JPEG, GIF or WebP image is kept" };
  const name = `${createHash("sha256").update(bytes).digest("hex")}.${kind}`;
  const files = join(dir, "files");
  const path = join(files, name);
  if (!existsSync(path)) {
    mkdirSync(files, { recursive: true });
    // Whole or not at all: a page never reads half an image.
    const partial = `${path}.${process.pid}.tmp`;
    writeFileSync(partial, bytes);
    renameSync(partial, path);
  }
  return { path: `files/${name}` };
}

/** The file kept under `name`, with its type, if the name is one we give and the file is there. */
export function fileAt(dir: string, name: string): { path: string; type: string } | undefined {
  if (!NAME.test(name)) return undefined;
  const kind = name.slice(name.lastIndexOf(".") + 1) as ImageKind;
  const path = join(dir, "files", name);
  return statSync(path, { throwIfNoEntry: false })?.isFile() ? { path, type: IMAGE_TYPES[kind] } : undefined;
}

/** `POST /api/files`: `{ base64 }`, one image (JSON, as every write: the guard takes nothing else), its path back, or why not. */
export async function keptImage(dir: string | undefined, request: Request): Promise<Response> {
  if (!dir) return answer({ error: "this companion keeps no files" }, 404);
  // Said too big before it is read whole: base64 weighs four bytes for three. The page always says its length.
  const length = request.headers.get("content-length");
  if (length === null) return answer({ error: "say the length of the image" }, 411);
  if (Number(length) > (MAX_IMAGE_BYTES / 3) * 4 + 1024) return answer({ error: TOO_BIG }, 413);
  const { base64 } = (await request.json().catch(() => ({}))) as { base64?: unknown };
  if (typeof base64 !== "string") return answer({ error: "`base64` must be a string" }, 400);
  const kept = storeImage(dir, Buffer.from(base64, "base64"));
  return answer(kept, "error" in kept ? 400 : 200);
}

/** `GET /files/<name>`: the image kept under that name, as its kind, never sniffed for another. */
export function servedImage(dir: string | undefined, name: string): Response {
  const found = dir ? fileAt(dir, name) : undefined;
  if (!found) return answer({ error: "no such image" }, 404);
  return new Response(Bun.file(found.path), {
    headers: {
      "content-type": found.type,
      "x-content-type-options": "nosniff",
      // Its name is its hash: the same name is always the same bytes.
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
}
