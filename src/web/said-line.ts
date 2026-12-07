/**
 * A line the page says of what happened: a session named, a text cut to one line. Apart from event-words.ts,
 * which says the events and is at its ceiling (T520).
 */
import type { Session } from "../domain/sessions.ts";

const MAX_LINE = 90;

/** A session as the page names it: its name once given, else its folder and the start of its id. */
export function sessionName(session: Session): string {
  if (session.name) return session.name;
  const id = session.id.slice(0, 6);
  const folder = session.cwd?.split("/").filter(Boolean).at(-1);
  return folder ? `${folder} · ${id}` : id;
}

/** A text on one line, cut with an ellipsis past `max` characters. */
export function clip(text: string, max = MAX_LINE): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}
