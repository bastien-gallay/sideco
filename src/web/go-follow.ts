/**
 * A link clicked in the terminal sends the page already open to a card (T378). Of
 * several tabs, the one last focused goes, and says so: the link's own tab then
 * closes. When no tab says so in time, the link's tab shows the card itself. A tab
 * out of sight for a while says that instead, and stays where it is: the browser
 * would not bring it forward, so the link's tab, which it does bring, shows the card
 * (T518).
 */
import { type Go, JUST_HIDDEN_MS } from "../domain/links.ts";
import { isMine } from "./last-tab.ts";

/*
 * A tab hidden a moment ago counts as in sight. A link clicked in the terminal opens its tab in the browser's front
 * window, often this tab's own: hidden by that very tab a moment ago, this one is still the page the reader sees, and
 * the link's tab closes back onto it (T378). Hidden for longer, behind another tab, a covered window or minimised, it
 * would not come forward: the link's tab shows the card (T518).
 */
let hiddenAt = document.hidden ? 0 : Number.POSITIVE_INFINITY;
document.addEventListener("visibilitychange", () => {
  hiddenAt = document.hidden ? Date.now() : Number.POSITIVE_INFINITY;
});

/*
 * A tab on its way to another address is not the one to send: the link may be that very address, typed in this tab,
 * and the link's tab is this tab once it has left (T635). It says it is out of sight, and the link shows the card.
 * However long the link takes to arrive: a navigation typed ends in the page gone. One that does not leave (a
 * download, a mailto, Escape) leaves the page here, and the reader's next gesture in it, or its return from the
 * back-forward cache, says it stayed.
 */
let leaving = false;
window.addEventListener("beforeunload", () => {
  leaving = true;
});
for (const stayed of ["pageshow", "pointerdown", "keydown"])
  window.addEventListener(stayed, () => {
    leaving = false;
  });

/** Whether the reader sees this tab, or did a moment ago, and it is staying. */
const inSight = (): boolean => !leaving && (!document.hidden || Date.now() - hiddenAt < JUST_HIDDEN_MS);

/** Goes where a link sends the page, when it is this tab's turn, and says it went. */
export function followGo(data: string, open: (board: string, card?: string) => void): void {
  if (!isMine()) return;
  const go = JSON.parse(data) as Go;
  const shown = inSight();
  if (shown) {
    // A note goes where a card would: the address names it in its place (T406).
    open(go.board, go.card ?? go.note);
    window.focus();
  }
  void fetch("api/go-ack", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ nonce: go.nonce, shown }),
  }).catch(() => {});
}
