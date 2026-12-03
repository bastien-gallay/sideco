/**
 * A session speaks for one project (T314): the first space it speaks to holds
 * it, and every other space refuses it until that space closes. Sharing a
 * session across spaces, with an explicit grant, comes later (S439).
 */
import { NO_SESSION } from "../domain/sessions.ts";

/** Why `session` is refused here, when another project holds it; undefined when it may speak. */
export function heldElsewhere(
  claim: ((session: string) => string | undefined) | undefined,
  session: string,
): string | undefined {
  const holder = claim?.(session);
  return holder === undefined
    ? undefined
    : `session ${session} speaks for the project ${holder}, not this one`;
}

export class Claims {
  private readonly held = new Map<string, string>();

  /** Binds `session` to `space` if no space holds it; returns the other space that does, if any. */
  claim(session: string, space: string): string | undefined {
    if (session === NO_SESSION) return undefined;
    const holder = this.held.get(session);
    if (holder !== undefined && holder !== space) return holder;
    this.held.set(session, space);
    return undefined;
  }

  /** Lets go of every session `space` held. */
  release(space: string): void {
    for (const [session, holder] of this.held) if (holder === space) this.held.delete(session);
  }
}
