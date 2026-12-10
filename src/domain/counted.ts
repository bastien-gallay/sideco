/**
 * What the costly loops did, counted (T591, S497): the events the digest stepped through, and those applied to a
 * workspace. Read by the budget tests (tests/unit/*-budget.test.ts), which count a paint's or a hook's work rather
 * than time it; the product only adds to them, a number each, and never reads them.
 *
 * A digest's step applies its event too: `applied` holds the steps, and the rest. The counts are the process's:
 * a budget reads what they grew by over its own work, and its tests do not run concurrently with others.
 */
export const counted = { stepped: 0, applied: 0 };

/** From now on: what the counts have grown by since, when asked. */
export function countFrom(): () => { stepped: number; applied: number } {
  const start = { ...counted };
  return () => ({ stepped: counted.stepped - start.stepped, applied: counted.applied - start.applied });
}
