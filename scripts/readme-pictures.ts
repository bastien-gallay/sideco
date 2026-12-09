/**
 * The pictures of the README, by the names the scripts write them under (T624): each in both themes, the dark one
 * with -dark. scripts/screenshots.ts takes the stills, scripts/loop.ts the film; tests/unit/readme-pictures.test.ts
 * holds the README to this list.
 */
import { SCHEMES, type Scheme, suffix } from "./site-pictures.ts";

export const STILLS = { marks: "sideco-marks", twoWorkshops: "sideco-two-workshops" } as const;
export const FILM = "sideco-loop";

/** A README picture's file name in a theme. */
export const readmePicture = (stem: string, scheme: Scheme, extension = "png") =>
  `${stem}${suffix(scheme)}.${extension}`;

/** Every file the README's pictures are written to. */
export const README_PICTURES = SCHEMES.flatMap((scheme) => [
  ...Object.values(STILLS).map((stem) => readmePicture(stem, scheme)),
  readmePicture(FILM, scheme, "gif"),
]);
