/**
 * A link clicked in the terminal sends the page already open to a card (T378). Of
 * several tabs, the one last focused goes, and says so: the link's own tab then
 * closes. When no tab says so in time, the link's tab shows the card itself.
 */
import { type Go, spaceOf } from "../domain/links.ts";

/**
 * Which tab of this space had the focus last. Every space of the companion shares one
 * origin, so one storage: the key names the space, or a tab of another project would
 * keep this one's links from it.
 */
const LAST_FOCUSED = `sideco.last-focused:${spaceOf(location.pathname) ?? ""}`;
const tab = crypto.randomUUID();

function remember(value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(LAST_FOCUSED);
    else localStorage.setItem(LAST_FOCUSED, value);
  } catch {
    // No storage: every tab goes, as when none was focused.
  }
}

/** True for the tab to go: the one last focused, or any when none is known. */
function isMine(): boolean {
  try {
    const last = localStorage.getItem(LAST_FOCUSED);
    return last === null || last === tab;
  } catch {
    return true;
  }
}

/** Notes this tab's focus from now on; a tab that leaves hands the part back. */
export function watchFocus(): void {
  window.addEventListener("focus", () => remember(tab));
  window.addEventListener("pagehide", () => {
    if (isMine()) remember(null);
  });
  if (document.hasFocus()) remember(tab);
}

/** Goes where a link sends the page, when it is this tab's turn, and says it went. */
export function followGo(data: string, open: (board: string, card?: string) => void): void {
  if (!isMine()) return;
  const go = JSON.parse(data) as Go;
  open(go.board, go.card);
  window.focus();
  void fetch("api/go-ack", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ nonce: go.nonce }),
  }).catch(() => {});
}
