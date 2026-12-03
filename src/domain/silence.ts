/**
 * A busy session Claude Code no longer tells about. After a turn cut by Esc it
 * sends neither Stop nor a notification (measured, T390): the session would stay
 * "thinking" for ever. Past `SILENT_MS` with no event, the page says how long it
 * has heard nothing rather than that Claude works. One long tool is silent too,
 * so the words assert neither: the time is all the page knows.
 */
import type { AgentStatus, Session } from "./sessions.ts";

/** Five minutes: longer than most tools run, short enough for a human who waits. */
export const SILENT_MS = 5 * 60 * 1000;

/** The status as the page can vouch for it at a given time. */
export type Heard = AgentStatus | "silent";

export const busy = (status: Heard): boolean => status === "thinking" || status === "running";

/** How long until a busy session falls silent at `now`: 0 once it has; none while it is not busy. */
export function silenceDue(session: Session, now: number): number | undefined {
  if (!busy(session.status)) return undefined;
  return Math.max(0, Date.parse(session.lastAt) + SILENT_MS - now);
}

/** The session's status at `now`: `silent` for a busy one not heard from for `SILENT_MS`. */
export function heardStatus(session: Session, now: number): Heard {
  return silenceDue(session, now) === 0 ? "silent" : session.status;
}
