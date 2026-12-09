/**
 * The page's part of the usage journal (T576): how each command was asked
 * for, and how often each key of the page was used. Nothing waits for it
 * (S438): the via rides along with the commands, the counts go every half
 * minute and when the page is hidden. The companion refuses them while the
 * journal is off; the page then stops sending.
 */
import type { Via } from "../domain/usage-names.ts";

/** A command sent later than this after the gesture was not asked for by it. */
const FRESH_MS = 1000;
const EVERY_MS = 30_000;

const EVENTS: Readonly<Record<string, Via>> = {
  keydown: "key",
  click: "click",
  dblclick: "dblclick",
  paste: "paste",
  contextmenu: "menu",
};

let last: { via: Via; at: number } | undefined;
let counts = new Map<string, number>();
let refused = false;

/** Notes the human's last gesture, before any handler of the page sees it. */
export function listenVia(page: EventTarget, now: () => number = () => Date.now()): void {
  for (const [type, via] of Object.entries(EVENTS))
    page.addEventListener(type, () => markVia(via, now()), { capture: true, passive: true });
}

export function markVia(via: Via, at = Date.now()): void {
  last = { via, at };
}

/** How the command being sent was asked for, if a gesture came just before it. */
export function viaNow(now = Date.now()): Via | undefined {
  return last && now - last.at <= FRESH_MS ? last.via : undefined;
}

export function countGesture(name: string): void {
  if (!refused) counts.set(name, (counts.get(name) ?? 0) + 1);
}

/** The same keys, each counted as `page.<its name>` when used. */
export function counted<T extends object>(keys: T): T {
  const wrapped = { ...keys } as Record<string, unknown>;
  for (const [name, act] of Object.entries(keys))
    if (typeof act === "function")
      wrapped[name] = (...args: unknown[]) => {
        countGesture(`page.${name}`);
        return act(...args);
      };
  return wrapped as T;
}

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/** Sends the counts held so far; a refusal means the journal is off, and the page stops counting. */
export async function sendCounts(send: Fetch = (input, init) => fetch(input, init)): Promise<void> {
  if (refused || counts.size === 0) return;
  const body = JSON.stringify({ counts: Object.fromEntries(counts) });
  counts = new Map();
  try {
    const answer = await send("api/usage", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive: true,
    });
    if (answer.status === 403) refused = true;
  } catch {
    // Out of reach: these counts are lost, the next ones will go.
  }
}

/** Listens for how commands are asked for, and sends the counts every half minute and as the page is hidden. */
export function startUsage(): void {
  listenVia(document);
  const timer = setInterval(() => {
    if (refused) clearInterval(timer);
    else void sendCounts();
  }, EVERY_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void sendCounts();
  });
}

/** For tests: nothing held, nothing refused. */
export function resetUsage(): void {
  last = undefined;
  counts = new Map();
  refused = false;
}
