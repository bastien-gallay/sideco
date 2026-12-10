/**
 * What Claude would be told now, for the page: the digest it will read, as the
 * marks and the count show it. The page asks at each paint, and a panel sliding
 * open paints at each frame (T588); the journal holds some 90 000 events, folded
 * once a reader (src/domain/digest-cache.ts).
 */

import type { Changes } from "../domain/digest.ts";
import { Replays } from "../domain/digest-cache.ts";
import type { Recorded } from "../domain/events.ts";
import type { Session } from "../domain/sessions.ts";

/** Two sessions are told about on a paint: the one chosen and the board's reader; a few more are kept. */
const replays = new Replays(4);

/**
 * What the agent would be told now: the same digest it will read. Without a session, nothing was read yet. The
 * journal grows only at its end; replaced, as by its past prepended, it is another array and folded anew.
 */
export function pendingChanges(events: readonly Recorded[], session: Session | undefined): Changes {
  return replays.changes(events, session?.deliveredUpTo ?? 0);
}
