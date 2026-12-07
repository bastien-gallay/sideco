/**
 * Tells an MCP client when the cards change (T563). Claude Code keeps the resources it listed: a card
 * added, renamed or removed since is found by its @ only once the server says the list changed. The
 * relay hears the companion's agent stream, the names of its events, and says it once a burst of
 * them is over. What a card holds needs no word: it is read again each time it is joined.
 *
 * Each time the stream opens, the list is said changed: a card may have come between the client's
 * list and the stream, or while a restarted companion was away. A cut stream is heard again after
 * a pause that grows, from the companion the relay reaches now.
 */
import { setTimeout as sleep } from "node:timers/promises";
import type { EventName } from "../domain/events.ts";
import type { Server } from "./client.ts";

/** The events that change which cards are open, their addresses or their titles. */
const LISTED: ReadonlySet<string> = new Set([
  "ElementAdded",
  "ElementRemoved",
  "ElementRestored",
  "ElementRenamed",
  "ElementRenumbered",
  "ElementMoved",
  "ElementMarked",
  "BoardCreated",
  "BoardRemoved",
  "BoardRestored",
  "BoardRetitled",
  // On a kanban, done is the last lane: which lane that is may change.
  "LaneAdded",
  "LaneMoved",
  "LaneRemoved",
] satisfies EventName[]);

export const LIST_CHANGED = JSON.stringify({
  jsonrpc: "2.0",
  method: "notifications/resources/list_changed",
});

export interface Pace {
  /** How long a burst of events is waited out: a batch of nine cards is one change, not nine. */
  settleMs: number;
  /** The pauses before hearing the stream again, the last one repeated: never a loop without one. */
  pausesMs: readonly [number, ...number[]];
}

export const PACE: Pace = { settleMs: 300, pausesMs: [1_000, 2_000, 5_000, 10_000] };

/** Hears the companion `reach` gives, until `signal` aborts; `say` writes one line to the client. */
export async function watchCards(
  reach: () => Server | undefined,
  say: (line: string) => void,
  signal: AbortSignal,
  pace: Pace = PACE,
): Promise<void> {
  const { pausesMs } = pace;
  for (let failed = 0; !signal.aborted; ) {
    const server = reach();
    const heard = server !== undefined && (await hear(server, say, signal, pace.settleMs));
    failed = heard ? 0 : failed + 1;
    await sleep(pausesMs[Math.min(failed, pausesMs.length - 1)] ?? pausesMs[0], undefined, { signal }).catch(
      () => {},
    );
  }
}

/** One stream, until it ends; whether it opened. */
async function hear(
  server: Server,
  say: (line: string) => void,
  signal: AbortSignal,
  settleMs: number,
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const changed = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => say(LIST_CHANGED), settleMs);
  };
  let opened = false;
  let cancel = (): void => {};
  try {
    const response = await server.fetch(`${server.url}/api/events?agent=1`, { signal });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      return false;
    }
    const reader = response.body.getReader();
    // A stream that goes on whatever its request: cancelled, it ends.
    cancel = () => void reader.cancel().catch(() => {});
    signal.addEventListener("abort", cancel, { once: true });
    for await (const frame of cut(reader, "\n\n")) {
      if (frame.startsWith("event: open")) {
        opened = true;
        changed();
      } else if (opened && listsChange(frame)) changed();
    }
  } catch {
    // A companion that went away, or a client that left: heard again after a pause, or not at all.
  } finally {
    signal.removeEventListener("abort", cancel);
    clearTimeout(timer);
  }
  return opened;
}

/** Whether a frame names an event that changes the list. */
function listsChange(frame: string): boolean {
  const data = frame.startsWith("data: ") ? frame.slice(6) : "";
  try {
    const names: unknown = JSON.parse(data);
    return Array.isArray(names) && names.some((name) => LISTED.has(String(name)));
  } catch {
    return false;
  }
}

/** A stream cut at each `separator`, the pieces as they come; what is left at its end too. */
export async function* cut(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  separator: string,
): AsyncIterable<string> {
  const decoder = new TextDecoder();
  let buffer = "";
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    buffer += decoder.decode(read.value, { stream: true });
    const pieces = buffer.split(separator);
    buffer = pieces.pop() ?? "";
    yield* pieces;
  }
  if (buffer !== "") yield buffer;
}
