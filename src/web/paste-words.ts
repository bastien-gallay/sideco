/** What the page says of an image it could not paste (T345), apart from the page so a test reads it. */
import type { Locale } from "../domain/i18n.ts";

interface PasteWords {
  kind: string;
  size: string;
  failed: string;
  /** Said when the demo refuses it (T497). */
  closed: string;
}

export const PASTE_WORDS: Record<Locale, PasteWords> = {
  en: {
    kind: "Only a PNG, JPEG, GIF or WebP image can be pasted",
    size: "An image is 5 MB at most",
    failed: "The companion could not keep the image",
    closed: "The demo keeps no image",
  },
  fr: {
    kind: "Seule une image PNG, JPEG, GIF ou WebP peut être collée",
    size: "Une image fait 5 Mo au plus",
    failed: "Le compagnon n'a pas pu garder l'image",
    closed: "La démo ne garde pas d'image",
  },
};

/** Why an image was not kept, by the companion's status: refused (the demo, T497), or failed; none, unreachable. */
export const whyNotKept = (status: number | undefined, words: PasteWords): string =>
  status === 403 ? words.closed : words.failed;
