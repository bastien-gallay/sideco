/**
 * The page paints on events; a session falling silent is the lack of one (T390).
 * So the page sets an alarm for the moment the sessions it shows would fall silent.
 */
import type { Session } from "../domain/sessions.ts";
import { silenceDue } from "../domain/silence.ts";

let alarm: ReturnType<typeof setTimeout> | undefined;

/** Calls `repaint` when the first of `sessions` busy at `now` falls silent; replaces the alarm set before. */
export function repaintAtSilence(
  sessions: readonly (Session | undefined)[],
  now: number,
  repaint: () => void,
): void {
  clearTimeout(alarm);
  const dues = sessions.flatMap((s) => {
    const due = s && silenceDue(s, now);
    return due ? [due] : [];
  });
  alarm = dues.length > 0 ? setTimeout(repaint, Math.min(...dues)) : undefined;
}
