/**
 * Which tab of this space had the focus last: of several tabs, that one acts for
 * them all, as when a link sends the page to a card (T378). Every space of the
 * companion shares one origin, so one storage: the key names the space, or a tab
 * of another project would act for this one.
 */
import { spaceOf } from "../domain/links.ts";

/** This page's space, which names what it keeps for its tabs alone. */
export const SPACE = spaceOf(location.pathname) ?? "";
const LAST_FOCUSED = `sideco.last-focused:${SPACE}`;
const tab = crypto.randomUUID();

function remember(value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(LAST_FOCUSED);
    else localStorage.setItem(LAST_FOCUSED, value);
  } catch {
    // No storage: every tab acts, as when none was focused.
  }
}

/** True for the tab to act: the one last focused, or any when none is known. */
export function isMine(): boolean {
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
