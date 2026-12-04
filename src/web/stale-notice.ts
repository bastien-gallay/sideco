/**
 * The page's word when its companion runs older code (T430): the presence says
 * `stale` (T394). Once a run, with the time it started in the reader's clock and
 * the command that renews it. The page restarts nothing itself: stopping the
 * companion stops every project it serves.
 */
import type { Locale } from "../domain/i18n.ts";
import type { Presence } from "../domain/presence.ts";

export const STALE_COMMAND = "sideco stop && sideco url";

/** Whether the notice is due: the run says stale, and was not told yet. */
export const staleToShow = (presence: Presence, shown: ReadonlySet<string>): boolean =>
  presence.stale === true && !shown.has(presence.run);

/** HH:MM in the reader's own clock. */
function hour(iso: string): string | undefined {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return undefined;
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(date.getHours())}:${two(date.getMinutes())}`;
}

const WORDS: Record<Locale, (at: string | undefined) => string> = {
  en: (at) =>
    `The companion runs older code${at ? ` (started at ${at})` : ""}. Starting it again stops the other projects it serves too: run`,
  fr: (at) =>
    `Le compagnon tourne sur un code plus ancien${at ? ` (démarré à ${at})` : ""}. Le relancer arrête aussi les autres projets qu'il sert : lance`,
};

/** What the notice says before the command. */
export const staleSaid = (started: string | undefined, locale: Locale): string =>
  WORDS[locale](started ? hour(started) : undefined);
