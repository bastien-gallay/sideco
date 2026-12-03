/**
 * A system notification when Claude points or hands over while the page is hidden
 * (T379). The reader allows it once, by a button of the focus bar, never on load.
 * Of several tabs, the one last focused tells; one tag per space keeps a single
 * notification, the latest, in the system's list. A click brings the page back
 * with the card open.
 */
import type { Recorded } from "../domain/events.ts";
import type { Workspace } from "../domain/workspace.ts";
import { TELL_WORDS, toTell } from "./focus-tell.ts";
import { isMine, SPACE } from "./last-tab.ts";
import { locale } from "./locale.ts";

const TAG = `sideco-focus:${SPACE}`;

const hasNotifications = (): boolean => typeof Notification !== "undefined";

/** True while the reader was never asked: the focus bar then offers to tell them. */
export const canAsk = (): boolean => hasNotifications() && Notification.permission === "default";

/** Asks, from a button the reader pressed: a browser asks only on a gesture. */
export async function askToTell(): Promise<void> {
  if (canAsk()) await Notification.requestPermission().catch(() => {});
}

/** Tells Claude's news in a system notification, when this page is hidden and it is this tab's turn. */
export function tellHidden(
  event: Recorded,
  ws: Workspace,
  open: (board: string, card?: string) => void,
): void {
  if (!hasNotifications() || Notification.permission !== "granted") return;
  if (document.visibilityState !== "hidden") return;
  // Most news tells nothing: the storage is read only for the rest.
  const told = toTell(event, ws, TELL_WORDS[locale]);
  if (!told || !isMine()) return;
  try {
    const shown = new Notification(told.title, { body: told.body, tag: TAG });
    shown.onclick = () => {
      window.focus();
      open(told.board, told.card);
      shown.close();
    };
  } catch {
    // A browser that shows them only from a service worker (Chrome on Android): the page says nothing more.
  }
}
