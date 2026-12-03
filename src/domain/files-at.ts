/**
 * The images of the details (T345): what the companion keeps, by which name, and
 * the paths a text cites them by, made absolute under the workspace's data folder
 * so that Claude, or agy, reads each where it is kept. Only what Claude reads,
 * 5 MB at most; never SVG, which can carry a script.
 */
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

/** The text with each image it cites at its path under `dataDir`; as it is without one (in memory). */
export function filesAt(text: string, dataDir: string | undefined): string {
  if (!dataDir) return text;
  // A folder with a space or a bracket in its path is written <so>, as markdown reads it whole.
  const at = (path: string): string =>
    /[\s()<>]/.test(dataDir) ? `<${dataDir}/${path}>` : `${dataDir}/${path}`;
  return text.replaceAll(CITED, (_cited, path: string) => `](${at(path)})`);
}
