/**
 * A board taken out of the page (out of main.ts, T171): downloaded as a file
 * in one of the export formats, or copied as a Mermaid diagram. main.ts says
 * which board and tells the reader what happened.
 */
import { EXTENSION, type ExportFormat, exportBoard } from "../domain/export/index.ts";
import { toMermaid } from "../domain/export/mermaid.ts";
import { imagesOf } from "../domain/files-at.ts";
import type { Locale } from "../domain/i18n.ts";
import type { Board } from "../domain/workspace.ts";
import { h } from "./dom.ts";
import { locale } from "./locale.ts";
import { shown } from "./store.ts";

const MIME: Record<ExportFormat, string> = {
  md: "text/markdown",
  html: "text/html",
  svg: "image/svg+xml",
  mermaid: "text/plain",
  json: "application/json",
  excalidraw: "application/vnd.excalidraw+json",
};

/** What the page says of the images an html page could not take in (T440): their links are left as written. */
const LEFT: Record<Locale, (count: number) => string> = {
  en: (count) =>
    count === 1
      ? "An image cited was not found: its link is left as it is"
      : `${count} images cited were not found: their links are left as they are`,
  fr: (count) =>
    count === 1
      ? "Une image citée est introuvable : son lien reste tel quel"
      : `${count} images citées sont introuvables : leurs liens restent tels quels`,
};

/**
 * Downloads the board as a file named after it. An html page takes in the images the board cites, as the
 * companion serves them, so that it stays one file (T440); it answers what it could not take in, said.
 */
export async function downloadBoard(board: Board, format: ExportFormat): Promise<string | undefined> {
  const images = format === "html" ? await fetched(imagesOf(board)) : new Map<string, string>();
  const left = format === "html" ? imagesOf(board).filter((path) => !images.has(path)).length : 0;
  const text = exportBoard(board, format, {
    exportedAt: new Date().toISOString(),
    locale,
    colours: shown().colours,
    imageSrc: (path) => images.get(path),
  });
  const url = URL.createObjectURL(new Blob([text], { type: MIME[format] }));
  const link = h("a", { href: url, download: `${board.id}.${EXTENSION[format]}` });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return left > 0 ? LEFT[locale](left) : undefined;
}

/** Each image the companion still serves, by its path, as a data: URI; one it does not is left out. */
async function fetched(paths: readonly string[]): Promise<Map<string, string>> {
  const taken = await Promise.all(
    paths.map(async (path): Promise<[string, string] | undefined> => {
      // Not found, or broken while read: left out, its link kept, and counted as such.
      try {
        const answer = await fetch(path);
        return answer.ok ? [path, await dataUri(await answer.blob())] : undefined;
      } catch {
        return undefined;
      }
    }),
  );
  return new Map(taken.filter((pair) => pair !== undefined));
}

const dataUri = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** Copies the board as a Mermaid diagram; false when the browser refused the clipboard. */
export async function copiedMermaid(board: Board): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(toMermaid(board, locale));
    return true;
  } catch {
    return false;
  }
}
