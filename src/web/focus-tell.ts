/**
 * What the page tells in a system notification while it is hidden (T379): that
 * Claude points at cards, or hands over with a question. Pure, so it is tested
 * apart from the browser; focus-notify.ts shows it.
 */
import type { Recorded } from "../domain/events.ts";
import type { Locale } from "../domain/i18n.ts";
import { findBoard, findElement, type Workspace } from "../domain/workspace.ts";
import { clip } from "./event-words.ts";

export interface TellWords {
  pointsAt: (what: string) => string;
  cards: (count: number) => string;
  /** A card's title, in the quotes of the language. */
  quoted: (title: string) => string;
  handsOver: string;
}

export const TELL_WORDS: Readonly<Record<Locale, TellWords>> = {
  en: {
    pointsAt: (what) => `Claude points at ${what}`,
    cards: (count) => `${count} cards`,
    quoted: (title) => `“${title}”`,
    handsOver: "Claude hands over to you",
  },
  fr: {
    pointsAt: (what) => `Claude pointe ${what}`,
    cards: (count) => `${count} cartes`,
    quoted: (title) => `« ${title} »`,
    handsOver: "Claude te passe la main",
  },
};

/** A notification's title stays on one line. */
const TITLE_MAX = 60;

export interface Told {
  title: string;
  body: string | undefined;
  board: string;
  card: string | undefined;
}

/** A card's title, short enough to leave room for the words around it. */
function named(ws: Workspace, board: string, id: string, room: number): string {
  const found = findBoard(ws, board);
  return clip((found && findElement(found, id)?.label) ?? id, room);
}

/** What Claude's news is to tell the reader away from the page; nothing for any other. */
export function toTell(event: Recorded, ws: Workspace, w: TellWords): Told | undefined {
  if (event.actor !== "agent") return undefined;
  if (event.event === "TurnPassed" && event.to === "human")
    return { title: w.handsOver, body: event.message, board: event.board, card: undefined };
  if (event.event !== "FocusSet" || event.ids.length === 0) return undefined;
  const [only, more] = event.ids;
  const card = more === undefined ? only : undefined;
  const room = TITLE_MAX - w.pointsAt(w.quoted("")).length;
  const what = card ? w.quoted(named(ws, event.board, card, room)) : w.cards(event.ids.length);
  return { title: w.pointsAt(what), body: event.reason, board: event.board, card };
}
