/** When a note was written, in the reader's words: the time today, the day before that, the year before this one. */

import type { Locale } from "../domain/i18n.ts";

export function noteWhen(iso: string, lang: Locale, now = new Date()): string {
  const at = new Date(iso);
  if (!iso || Number.isNaN(at.getTime())) return "";
  const time: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
  if (at.toDateString() === now.toDateString()) return at.toLocaleTimeString(lang, time);
  const year = at.getFullYear() === now.getFullYear() ? {} : { year: "numeric" as const };
  return at.toLocaleString(lang, { day: "numeric", month: "short", ...year, ...time });
}
