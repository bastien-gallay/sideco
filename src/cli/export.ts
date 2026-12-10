/**
 * What takes the boards out of the workspace from the terminal: one board in a
 * format, all of them as model files (a template, T376), or all of them as a
 * static site.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { toIndexHtml } from "../domain/export/html.ts";
import { EXPORT_FORMATS, EXTENSION, exportBoard } from "../domain/export/index.ts";
import { toModel } from "../domain/export/model.ts";
import { IMAGE_TYPES, type ImageKind, imagesOf } from "../domain/files-at.ts";
import { type Locale, WORDS } from "../domain/i18n.ts";
import { originOf } from "../domain/origin.ts";
import type { Workspace } from "../domain/workspace.ts";
import { dataDir } from "../server/start.ts";
import { type Args, UsageError } from "./args.ts";
import { chooseBoard } from "./choose.ts";
import { findServer } from "./client.ts";

/**
 * Writes one board in the format asked for, to a file or to the terminal. To the terminal it waits until all is
 * written: a pipe holds 64 KB, and a reader slow to empty it lost the rest when the command left at once (T302).
 */
export async function exportOne(root: string, ws: Workspace, args: Args, locale: Locale): Promise<number> {
  // Every board, as a template (T376).
  if (args.flags.has("all")) return exportAll(ws, args);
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
    originLabel: originOf(ws, board)?.label,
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

/**
 * Writes every board as a model file into a folder, which `sideco init --template DIR` reads again (T376). The files
 * are numbered, as the template reads them in the order of their names: its boards come in the project's order.
 */
export function exportAll(ws: Workspace, args: Args): number {
  const out = allInto(ws, args);
  // With --empty, each board keeps its lanes and its question, not its cards (N780).
  const empty = args.flags.has("empty");
  mkdirSync(out, { recursive: true });
  ws.boards.forEach((board, i) => {
    const model = toModel(board, originOf(ws, board)?.label);
    writeFileSync(
      join(out, `${i + 1}-${board.id}.${EXTENSION.json}`),
      `${JSON.stringify(empty ? { ...model, elements: [], edges: [] } : model, null, 2)}\n`,
    );
    // The template takes the model files only: an image cited stays in this project (T376).
    const images = empty ? 0 : imagesOf(board).length;
    if (images > 0)
      console.error(
        `sideco: ${board.id} cites ${images} image${images === 1 ? "" : "s"}, left out of the template`,
      );
  });
  console.log(`wrote ${ws.boards.length} model file${ws.boards.length === 1 ? "" : "s"} to ${out}`);
  return 0;
}

/** Where `--all` writes, once what it is asked is a template to write: every board, as model files, into a new folder. */
function allInto(ws: Workspace, args: Args): string {
  const format = args.flags.get("format") ?? "json";
  if (format !== "json") throw new UsageError(`--all writes the boards as model files, not ${format}`);
  if (args.positional[0] ?? args.flags.get("board"))
    throw new UsageError("--all writes every board: name none");
  if (ws.boards.length === 0) throw new UsageError("--all has no board to write");
  const out = args.flags.get("out");
  if (!out) throw new UsageError("--all writes a folder: -o DIR");
  // Old model files would mix with the new ones, and come back in the template.
  if (existsSync(out) && readdirSync(out).some((name) => name.endsWith(`.${EXTENSION.json}`)))
    throw new UsageError(`${out} holds model files already: write the template into a new folder`);
  return out;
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
    ...(b.folder ? { folder: b.folder } : {}),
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
