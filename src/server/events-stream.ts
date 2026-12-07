/**
 * What a page hears from the companion: the journal's events as they come, the
 * presence, where a link sends it, a keepalive; and the history it opened
 * without. Out of http.ts, which grew past its size (T542).
 */
import type { Presence } from "../domain/presence.ts";
import { json, sent } from "./answers.ts";
import { staleNote } from "./code-age.ts";
import type { Site } from "./http.ts";
import type { Hub } from "./hub.ts";
import { sayFor, visitorOf } from "./share.ts";

const KEEPALIVE_MS = 25_000;

/** `GET /api/events`: the page's stream, from a snapshot or from the event it last had. */
export function stream(site: Site, request: Request, url: URL): Response {
  const { hub } = site;
  const after = Number(request.headers.get("last-event-id") ?? url.searchParams.get("after") ?? 0) || 0;
  const encoder = new TextEncoder();
  const say = sayFor(visitorOf(request));
  let close = (): void => {};

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string): void => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          close();
        }
      };
      if (after === 0 && url.searchParams.has("snapshot")) {
        const opening = hub.opening();
        send(`event: snapshot\n${frame(opening.workspace.seq, say(opening))}`);
      } else for (const event of hub.pageEventsAfter(after)) send(frame(event.seq, say([event])));
      // A reset puts another hub in this one's place (T498): the page comes back to it.
      close = listen(site, send, say, () => {
        close();
        controller.close();
      });
      request.signal.addEventListener("abort", close);
    },
    cancel() {
      close();
    },
  });
  return new Response(body, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" },
  });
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
  const presence = (listening: number): void => {
    const said: Presence = { listening, run: hub.run, build: page.build, ...staleNote(code) };
    toldStale ||= said.stale === true;
    send(named("presence", said));
  };
  presence(hub.listening);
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
    if (!toldStale && code?.stale()) presence(hub.listening);
  }, site.keepaliveMs ?? KEEPALIVE_MS);
  return () => {
    stopEvents();
    stopPresence();
    stopGo();
    stopClosed();
    clearInterval(keepalive);
  };
}

/** The events a page opened without (see `Hub.opening`), up to `upTo`. */
export function history(hub: Hub, url: URL, say: (value: unknown) => string): Response {
  const upTo = url.searchParams.get("upTo") ?? "";
  if (!/^\d+$/.test(upTo)) return json({ error: "upTo must be a sequence number" }, 400);
  return sent(say({ events: hub.pageEventsUpTo(Number(upTo)) }));
}

/** A frame of its own kind, outside the journal: no id, so a page never resumes from it. */
const named = (event: string, data: unknown): string => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

/** A frame of the journal, its data already said as the page may read it. */
function frame(seq: number, data: string): string {
  return `id: ${seq}\ndata: ${data}\n\n`;
}
