/**
 * The images of the details (T345): what the companion keeps, by which name, and
 * the paths a text cites them by, made absolute under the workspace's data folder
 * so that Claude, or agy, reads each where it is kept. Only what Claude reads,
 * 5 MB at most; never SVG, which can carry a script.
 */
import type { Board } from "./workspace.ts";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const TOO_BIG = "an image is 5 MB at most";

/** Each kind kept, with the type it is served as. */
export const IMAGE_TYPES = {
  png: "image/png",
  jpg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
} as const;
export type ImageKind = keyof typeof IMAGE_TYPES;

/** A kept image's name: the hash of its bytes, then its kind. Nothing else is ever read back. */
export const IMAGE_NAME = String.raw`[0-9a-f]{64}\.(?:${Object.keys(IMAGE_TYPES).join("|")})`;

const CITED = new RegExp(String.raw`\]\((files\/${IMAGE_NAME})\)`, "g");

/** The images some texts cite, by the path the page cites them by, `files/<name>`: each once (T395). */
export function citedFiles(texts: readonly string[]): string[] {
  return [...new Set(texts.flatMap((text) => [...text.matchAll(CITED)].map((m) => m[1] ?? "")))];
}

/** The images a board's details and notes cite, by their path `files/<name>`: what leaves with it (T395, T440). */
export const imagesOf = (board: Board): string[] =>
  citedFiles([...board.elements.map((e) => e.detail ?? ""), ...board.notes.map((n) => n.text)]);

/** An image cited as markdown, `![alt](files/<name>)`, in a text already escaped for HTML. */
const SHOWN = new RegExp(String.raw`!\[([^\]]*)\]\((files\/${IMAGE_NAME})\)`, "g");

/**
 * The escaped text with each image it cites shown as one (T395), its source as `src` gives it: the path itself
 * by default. Where `src` has none, the file is not kept: the citation is left as it is written.
 */
export function shownImages(
  escaped: string,
  src: (path: string) => string | undefined = (path) => path,
): string {
  return escaped.replaceAll(SHOWN, (cited, alt: string, path: string) => {
    const at = src(path);
    return at === undefined ? cited : `<img alt="${alt}" src="${at}">`;
  });
}

/** The text with each image it cites at its path under `dataDir`; as it is without one (in memory). */
export function filesAt(text: string, dataDir: string | undefined): string {
  if (!dataDir) return text;
  // A folder with a space or a bracket in its path is written <so>, as markdown reads it whole.
  const at = (path: string): string =>
    /[\s()<>]/.test(dataDir) ? `<${dataDir}/${path}>` : `${dataDir}/${path}`;
  return text.replaceAll(CITED, (_cited, path: string) => `](${at(path)})`);
}

/**
 * The text with each image it cites at its path under `dataDir` written back as the
 * page cites it, `files/<name>` (T422): what filesAt showed an agent comes back as
 * the page reads it when the agent writes it again. As it is without a folder.
 */
export function filesIn(text: string, dataDir: string | undefined): string {
  if (!dataDir) return text;
  const at = new RegExp(String.raw`\]\(<?${RegExp.escape(dataDir)}\/(files\/${IMAGE_NAME})>?\)`, "g");
  return text.replaceAll(at, (_at, path: string) => `](${path})`);
}

/** A command with each of its top-level texts read by filesIn: a detail, a note, a reply, a name. */
export function citedIn<T extends object>(command: T, dataDir: string | undefined): T {
  if (!dataDir) return command;
  const entries = Object.entries(command).map(([key, value]) => [
    key,
    typeof value === "string" ? filesIn(value, dataDir) : value,
  ]);
  return Object.fromEntries(entries) as T;
}
