/** When a note was written, in the reader's words: the time today, the day before that, the year before this one. */

import type { Locale } from "../domain/i18n.ts";

const TIME: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };

/** The formatters, made once per language and shape: one per note at each paint cost a frame on a busy board (T596). */
const formats = new Map<string, Intl.DateTimeFormat>();

function format(lang: Locale, shape: "time" | "day" | "year"): Intl.DateTimeFormat {
  const key = `${lang}/${shape}`;
  let made = formats.get(key);
  if (!made) {
    const day = { day: "numeric", month: "short", ...TIME } as const;
    const options = shape === "time" ? TIME : shape === "day" ? day : { ...day, year: "numeric" as const };
    made = new Intl.DateTimeFormat(lang, options);
    formats.set(key, made);
  }
  return made;
}

export function noteWhen(iso: string, lang: Locale, now = new Date()): string {
  const at = new Date(iso);
  if (!iso || Number.isNaN(at.getTime())) return "";
  if (at.toDateString() === now.toDateString()) return format(lang, "time").format(at);
  return format(lang, at.getFullYear() === now.getFullYear() ? "day" : "year").format(at);
}
