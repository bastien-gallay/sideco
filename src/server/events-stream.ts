/**
 * What a page hears from the companion: the journal's events as they come, the
 * presence, where a link sends it, a keepalive; and the history it opened
 * without. Out of http.ts, which grew past its size (T542).
 */
import type { Presence } from "../domain/presence.ts";
import { json, sent } from "./answers.ts";
import { staleNote } from "./code-age.ts";
import { DEMO_LIMITS } from "./demo.ts";
import type { Site } from "./http.ts";
import type { Hub } from "./hub.ts";
import { sayFor, visitorOf } from "./share.ts";

const KEEPALIVE_MS = 25_000;
/** How soon a page cut from the companion asks again. */
const RECONNECT_MS = 500;

/** `GET /api/events`: the page's stream, from a snapshot or from the event it last had. */
export function stream(site: Site, request: Request, url: URL): Response {
  const { hub } = site;
  const visitor = visitorOf(request);
  if (url.searchParams.has("agent") && !visitor) return agentStream(site, request);
  const demo = visitor?.demo === true;
  const place = demo ? streamPlace(hub, request) : () => {};
  if (place instanceof Response) return place;
  const after = Number(request.headers.get("last-event-id") ?? url.searchParams.get("after") ?? 0) || 0;
  const encoder = new TextEncoder();
  const say = sayFor(visitor);
  // What a stranger's page may leave unread before it is let go (T542); this machine's pages are not weighed.
  const holds = demo ? DEMO_LIMITS.queued : Number.POSITIVE_INFINITY;
  let close = place;

  const body = new ReadableStream<Uint8Array>(
    {
      start(controller) {
        // A page of this machine cut from a companion that restarts asks again soon, not after the
        // browser's 3 s (T625): a field of the first frame. A stranger's keeps the browser's pace.
        let retry = demo ? "" : `retry: ${RECONNECT_MS}\n`;
        const send = (text: string): void => {
          try {
            controller.enqueue(encoder.encode(retry + text));
            retry = "";
            // A page that reads no more is let go: it comes back from the event it last had.
            if ((controller.desiredSize ?? 0) < -holds) {
              close();
              controller.error(new Error("the page reads no more"));
            }
          } catch {
            close();
          }
        };
        if (fromSnapshot(hub, after, url, demo)) {
          const opening = hub.opening();
          send(`event: snapshot\n${frame(opening.workspace.seq, say(opening))}`);
        } else for (const event of hub.pageEventsAfter(after)) send(frame(event.seq, say([event])));
        // A reset puts another hub in this one's place (T498): the page comes back to it.
        const stop = listen(site, send, say, () => {
          close();
          controller.close();
        });
        close = () => {
          stop();
          place();
        };
        request.signal.addEventListener("abort", close);
      },
      cancel() {
        close();
      },
    },
    // Weighed in bytes, so that what waits unread is known.
    new ByteLengthQueuingStrategy({ highWaterMark: 0 }),
  );
  return new Response(body, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" },
  });
}

/**
 * `GET /api/events?agent=1`: what an MCP relay hears (T563), the names of the events from now on. It is
 * no page: not counted among them, so not a human who could send, nor one that keeps the companion up;
 * sent no link nor presence. It opens with `event: open`.
 */
function agentStream(site: Site, request: Request): Response {
  const { hub } = site;
  const encoder = new TextEncoder();
  let stop = (): void => {};
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string): void => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop();
        }
      };
      send("event: open\ndata: {}\n\n");
      const stopEvents = hub.hear((events) =>
        send(`data: ${JSON.stringify(events.map((e) => e.event))}\n\n`),
      );
      const keepalive = setInterval(() => send(": keepalive\n\n"), site.keepaliveMs ?? KEEPALIVE_MS);
      const stopClosed = hub.whenClosed(() => {
        stop();
        controller.close();
      });
      stop = () => {
        stopEvents();
        stopClosed();
        clearInterval(keepalive);
      };
      request.signal.addEventListener("abort", () => stop());
    },
    cancel() {
      stop();
    },
  });
  return new Response(body, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-store" },
  });
}

/**
 * Whether a page starts from a snapshot: it asked for one, or it is a stranger's too far behind, whose
 * catching up event by event would cost the whole journal (T542).
 */
const fromSnapshot = (hub: Hub, after: number, url: URL, demo: boolean): boolean =>
  (after === 0 && url.searchParams.has("snapshot")) ||
  (demo && hub.workspace.seq - after > DEMO_LIMITS.behind);

/** The streams strangers follow the demo in, by address, for each hub: a reset starts them again (T542). */
const demoStreams = new WeakMap<Hub, Map<string, number>>();

/** A place among the demo's streams for this stranger, given back by the function returned; or why there is none. */
function streamPlace(hub: Hub, request: Request): (() => void) | Response {
  const counts = demoStreams.get(hub) ?? new Map<string, number>();
  demoStreams.set(hub, counts);
  const address = request.headers.get("cf-connecting-ip") ?? "";
  const mine = counts.get(address) ?? 0;
  const { streamsFrom, streams } = DEMO_LIMITS;
  if (mine >= streamsFrom)
    return json({ error: `an address follows the demo in ${streamsFrom} pages at most` }, 429);
  if ([...counts.values()].reduce((all, n) => all + n, 0) >= streams)
    return json({ error: `the demo is followed in ${streams} pages at most: try again soon` }, 503);
  counts.set(address, mine + 1);
  let given = false;
  return () => {
    if (given) return;
    given = true;
    const left = (counts.get(address) ?? 1) - 1;
    if (left > 0) counts.set(address, left);
    else counts.delete(address);
  };
}

/** What a page hears once caught up: who listens, each batch, where a link sends it; and a keepalive. */
function listen(
  site: Site,
  send: (text: string) => void,
  say: (value: unknown) => string,
  end: () => void,
): () => void {
  const { hub, page, code } = site;
  let toldStale = false;
  const presence = (listening: string[]): void => {
    const said: Presence = { listening, run: hub.run, build: page.build, ...staleNote(code) };
    toldStale ||= said.stale === true;
    send(named("presence", said));
  };
  presence(hub.listeningSessions);
  // A batch is one frame: the page applies it whole, then paints once (T380).
  const stopEvents = hub.subscribe((events) => {
    const last = events.at(-1);
    if (last) send(frame(last.seq, say(events)));
  });
  const stopPresence = hub.onPresence(presence);
  // Where a link sends the page (T378): no journal event, so never kept nor replayed.
  const stopGo = hub.guide.follow((go) => send(named("go", go)));
  const stopClosed = hub.whenClosed(end);
  const keepalive = setInterval(() => {
    send(": keepalive\n\n");
    // A page left open hears once that the code changed under the companion (T394).
    if (!toldStale && code?.stale()) presence(hub.listeningSessions);
  }, site.keepaliveMs ?? KEEPALIVE_MS);
  return () => {
    stopEvents();
    stopPresence();
    stopGo();
    stopClosed();
    clearInterval(keepalive);
  };
}

/** The history last said to strangers, for each hub: said again only once the journal moved (T542). */
const histories = new WeakMap<Hub, { key: string; text: string }>();

/** The events a page opened without (see `Hub.opening`), up to `upTo`; a stranger's, said once for all of them. */
export function history(hub: Hub, url: URL, say: (value: unknown) => string, shared = false): Response {
  const upTo = url.searchParams.get("upTo") ?? "";
  if (!/^\d+$/.test(upTo)) return json({ error: "upTo must be a sequence number" }, 400);
  if (!shared) return sent(say({ events: hub.pageEventsUpTo(Number(upTo)) }));
  const key = `${upTo}:${hub.workspace.seq}`;
  const kept = histories.get(hub);
  if (kept?.key === key) return sent(kept.text);
  const text = say({ events: hub.pageEventsUpTo(Number(upTo)) });
  histories.set(hub, { key, text });
  return sent(text);
}

/** A frame of its own kind, outside the journal: no id, so a page never resumes from it. */
const named = (event: string, data: unknown): string => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

/** A frame of the journal, its data already said as the page may read it. */
function frame(seq: number, data: string): string {
  return `id: ${seq}\ndata: ${data}\n\n`;
}
