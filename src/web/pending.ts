/**
 * What Claude would be told now, for the page: the digest it will read, as the
 * marks and the count show it.
 */

import { type Changes, describeChanges } from "../domain/digest.ts";
import type { Recorded } from "../domain/events.ts";
import type { Session } from "../domain/sessions.ts";

/** What the agent would be told now: the same digest it will read. Without a session, nothing was read yet. */
export function pendingChanges(events: readonly Recorded[], session: Session | undefined): Changes {
  return describeChanges(events, session?.deliveredUpTo ?? 0);
}
