/**
 * A link clicked in the terminal sends the page already open to a card (T378). Of
 * several tabs, the one last focused goes, and says so: the link's own tab then
 * closes. When no tab says so in time, the link's tab shows the card itself.
 */
import type { Go } from "../domain/links.ts";
import { isMine } from "./last-tab.ts";

/** Goes where a link sends the page, when it is this tab's turn, and says it went. */
export function followGo(data: string, open: (board: string, card?: string) => void): void {
  if (!isMine()) return;
  const go = JSON.parse(data) as Go;
  // A note goes where a card would: the address names it in its place (T406).
  open(go.board, go.card ?? go.note);
  window.focus();
  void fetch("api/go-ack", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ nonce: go.nonce }),
  }).catch(() => {});
}
