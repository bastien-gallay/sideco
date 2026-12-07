/**
 * Where Claude waits for the human, as pure functions of the journal: the board
 * of a turn handed to them, and what the foot of the page and the tab say.
 */

import { DEFAULT_LOCALE, type Locale } from "../domain/i18n.ts";
import type { Workspace } from "../domain/workspace.ts";
import { MESSAGES } from "./messages.ts";

/**
 * Where Claude waits for the human: the board of a turn handed to them, a session listens for first, else the
 * latest; and the others that wait too.
 */
export interface Waiting {
  board: string;
  title: string;
  message?: string;
  /** The titles of the other boards Claude waits on, latest first (T551). */
  also: string[];
  /** The session that handed over, when one did (T549). */
  by?: string;
}

/** What is said while Claude waits: at the foot of the page, and in the tab for who looks at another one. */
export interface WaitsNotice {
  text: string;
  /** What the tab of the browser says before its own name. */
  tab: string;
  /** A session listens for the answer: Claude does nothing until it comes. */
  blocked: boolean;
  /** What the "+N" says, with others waiting too (T551). */
  also?: string;
}

/** `here`: the board Claude waits on is the one on screen. */
export function waitsNotice(
  waiting: Waiting,
  here: boolean,
  listening: number,
  locale: Locale = DEFAULT_LOCALE,
): WaitsNotice {
  const m = MESSAGES[locale];
  const blocked = listening > 0;
  const [alone, on] = blocked ? [m.claudeBlocked, m.claudeBlockedOn] : [m.claudeWaits, m.claudeWaitsOn];
  const also = waiting.also.length > 0 ? m.claudeWaitsOn(waiting.also.join(", ")) : undefined;
  return { text: here ? alone : on(waiting.title), tab: `● ${alone}`, blocked, ...(also ? { also } : {}) };
}

/** The name of the tab: that Claude waits first, where a narrow tab still shows it; then the board. */
export function tabTitle(notice: WaitsNotice | undefined, board: string | undefined): string {
  return [notice?.tab, board, "Sideco"].filter(Boolean).join(" · ");
}

/** `listens`: whether a session listens for the answer to a wait, which is then said before the latest (T551). */
export function claudeWaits(
  ws: Workspace,
  listens: (wait: { board: string; by?: string }) => boolean = () => false,
): Waiting | undefined {
  // A turn handed back on any board ends every wait before it; words in a terminal end the waits of that session
  // alone, or every wait when none is known to have handed over (T550).
  const handedBack = Math.max(
    0,
    ...ws.boards.map((board) => (board.turn?.to === "agent" ? board.turn.seq : 0)),
  );
  const spoke = (by: string | undefined): number =>
    Math.max(
      0,
      ...ws.sessions
        .filter((session) => by === undefined || session.id === by)
        .map((session) => session.turns.at(-1)?.startedSeq ?? 0),
    );
  const handed = ws.boards
    .filter(
      (board) => board.turn?.to === "human" && board.turn.seq > Math.max(handedBack, spoke(board.turn.by)),
    )
    .sort((a, b) => (b.turn?.seq ?? 0) - (a.turn?.seq ?? 0));
  const lead = handed.find((board) => listens({ board: board.id, by: board.turn?.by })) ?? handed[0];
  if (!lead) return undefined;
  const { message, by } = lead.turn ?? {};
  const also = handed.filter((board) => board !== lead).map((board) => board.title);
  return { board: lead.id, title: lead.title, message, by, also };
}
