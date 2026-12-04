/**
 * What takes the boards out of the workspace from the terminal: one board in a
 * format, or all of them as a static site.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { toIndexHtml } from "../domain/export/html.ts";
import { EXPORT_FORMATS, EXTENSION, exportBoard } from "../domain/export/index.ts";
import { citedFiles, IMAGE_TYPES, type ImageKind } from "../domain/files-at.ts";
import { type Locale, WORDS } from "../domain/i18n.ts";
import type { Board, Workspace } from "../domain/workspace.ts";
import { dataDir } from "../server/start.ts";
import { type Args, UsageError } from "./args.ts";
import { chooseBoard } from "./choose.ts";
import { findServer } from "./client.ts";

/**
 * Writes one board in the format asked for, to a file or to the terminal. To the terminal it waits until all is
 * written: a pipe holds 64 KB, and a reader slow to empty it lost the rest when the command left at once (T302).
 */
export async function exportOne(root: string, ws: Workspace, args: Args, locale: Locale): Promise<number> {
  const board = chooseBoard(ws, args.positional[0] ?? args.flags.get("board"));
  const format = EXPORT_FORMATS.find((f) => f === (args.flags.get("format") ?? "md"));
  if (!format) throw new UsageError(`--format is one of: ${EXPORT_FORMATS.join(", ")}`);
  const kept = dataDir(root);
  const images = format === "md" || format === "html" ? keptImages(kept, imagesOf(board)) : [];
  const text = exportBoard(board, format, {
    exportedAt: new Date().toISOString(),
    locale,
    colours: ws.colours,
    // One file: the images are in the page (T395).
    imageSrc: (path) => (images.includes(path) ? dataUri(kept, path) : undefined),
  });
  const out = args.flags.get("out");
  // Beside the note, where it cites them (T395).
  if (format === "md" && out) copyImages(kept, images, dirname(out));
  if (out) {
    writeFileSync(out, text);
    console.log(`wrote ${out}`);
  } else {
    await Bun.write(Bun.stdout, text);
  }
  return 0;
}

/** Writes every board as a static site, and says where. */
export async function publish(root: string, ws: Workspace, args: Args, locale: Locale): Promise<number> {
  const out = resolve(args.flags.get("out") ?? join(dataDir(root), "site"));
  mkdirSync(out, { recursive: true });
  // The images its pages cite, where they cite them; one not kept keeps its link as written (T395).
  const kept = dataDir(root);
  const images = keptImages(kept, [...new Set(ws.boards.flatMap(imagesOf))]);
  copyImages(kept, images, out);
  const meta = {
    exportedAt: new Date().toISOString(),
    locale,
    colours: ws.colours,
    imageSrc: (path: string) => (images.includes(path) ? path : undefined),
  };
  for (const board of ws.boards) {
    for (const format of EXPORT_FORMATS) {
      if (format !== "mermaid")
        writeFileSync(join(out, `${board.id}.${EXTENSION[format]}`), exportBoard(board, format, meta));
    }
  }
  const entries = ws.boards.map((b) => ({
    id: b.id,
    title: b.title,
    format: b.format,
    elements: b.elements.length,
  }));
  writeFileSync(join(out, "index.html"), toIndexHtml(WORDS[locale].site, entries, meta));
  // Publishing only writes files; a companion out of reach just leaves the address unsaid.
  const server =
    out === join(dataDir(root), "site") ? await findServer(root).catch(() => undefined) : undefined;
  console.log(
    `published ${ws.boards.length} board${ws.boards.length === 1 ? "" : "s"} to ${out}${server ? `\nserved at ${server.url}/pub/` : ""}`,
  );
  return 0;
}

/** The images a board's details and notes cite, by their path `files/<name>` (T395). */
const imagesOf = (board: Board): string[] =>
  citedFiles([...board.elements.map((e) => e.detail ?? ""), ...board.notes.map((n) => n.text)]);

/** The images cited that are kept; each one that is not is said on stderr, and its link is left as it is. */
function keptImages(kept: string, paths: readonly string[]): string[] {
  const missing = paths.filter((path) => !existsSync(join(kept, path)));
  for (const path of new Set(missing))
    console.error(`sideco: ${path} is cited but not kept here; its link is left as it is`);
  return paths.filter((path) => !missing.includes(path));
}

function copyImages(kept: string, paths: readonly string[], to: string): void {
  if (paths.length > 0) mkdirSync(join(to, "files"), { recursive: true });
  for (const path of paths) copyFileSync(join(kept, path), join(to, path));
}

/** An image as the page itself carries it. */
function dataUri(kept: string, path: string): string {
  const type = IMAGE_TYPES[path.split(".").at(-1) as ImageKind];
  return `data:${type};base64,${readFileSync(join(kept, path)).toString("base64")}`;
}
