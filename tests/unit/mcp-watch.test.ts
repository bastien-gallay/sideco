import { beforeEach, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import type { Server } from "../../src/cli/client.ts";
import { LIST_CHANGED, watchCards } from "../../src/cli/mcp-watch.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import type { Actor } from "../../src/domain/events.ts";
import { handler } from "../../src/server/http.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { T0 } from "../support.ts";

let hub: Hub;
let server: Server;
const human = (script: string, board = "atelier"): void => {
  hub.dispatch(parseBatch(script, board).map(parseCommand), { actor: "human" as Actor });
};

beforeEach(() => {
  hub = new Hub(memoryJournal(), () => new Date(T0));
  const handle = handler({
    hub,
    page: { html: "", build: "b", worker: "" },
    root: "/repo",
    siteDir: "/repo/site",
  });
  human('board new "Atelier" --id atelier\nadd event "Avant" --col 1');
  server = {
    url: "http://127.0.0.1:1",
    links: "go",
    fetch: (url, init) => handle(new Request(url, { ...init, headers: { host: "127.0.0.1:1" } })),
  };
});

/** What the relay says while `act` runs, the watch opened before it. */
async function heard(act: () => void | Promise<void>): Promise<string[]> {
  const said: string[] = [];
  const stop = new AbortController();
  const watching = watchCards(
    () => server,
    (line) => said.push(line),
    stop.signal,
    { settleMs: 20, pausesMs: [10] },
  );
  await Bun.sleep(50);
  await act();
  await Bun.sleep(60);
  stop.abort();
  await watching;
  return said;
}

test("the list is said changed once the stream opens, then once per burst of cards, not for a note (T563)", async () => {
  const said = await heard(async () => {
    human('add event "Un" --col 1\nadd event "Deux" --col 1');
    human('rename E1 "Avant tout"');
    await Bun.sleep(60);
    human('note "Une question" --on E1');
  });
  // Once on opening, a card may have come since the client listed them; once for the burst.
  expect(said).toEqual([LIST_CHANGED, LIST_CHANGED]);
});

test("a lane added after a kanban's last changes which cards are done: the list is said changed", async () => {
  human('board new "Suivi" --format kanban --id suivi\nadd task "Faite" --lane done', "suivi");
  const said = await heard(() => human('lane add "Archivées"', "suivi"));
  expect(said).toEqual([LIST_CHANGED, LIST_CHANGED]);
});

test("the relay's stream is no page: not counted among them, so no human is taken for there (T563)", async () => {
  let watching = -1;
  await heard(() => {
    watching = hub.watching;
  });
  expect(watching).toBe(0);
});

test("a stream cut, as when the companion restarts, is heard again after a growing pause (T563)", async () => {
  const OPEN = new TextEncoder().encode("event: open\ndata: {}\n\n");
  const fetched: number[] = [];
  const started = Date.now();
  // A stream that ends at once, as a companion stopping cuts it; one not up yet; one back.
  const answers = [
    () =>
      new Response(
        new ReadableStream({
          start: (c) => {
            c.enqueue(OPEN);
            c.close();
          },
        }),
      ),
    () => {
      throw Object.assign(new Error("Unable to connect"), { code: "ECONNREFUSED" });
    },
    () => new Response(new ReadableStream({ start: (c) => c.enqueue(OPEN) })),
  ];
  server = {
    url: "http://127.0.0.1:1",
    links: "go",
    fetch: async () => {
      fetched.push(Date.now() - started);
      const next = answers.shift();
      if (!next) throw new Error("heard once too often");
      return next();
    },
  };
  const said: string[] = [];
  const stop = new AbortController();
  const watching = watchCards(
    () => server,
    (line) => said.push(line),
    stop.signal,
    { settleMs: 5, pausesMs: [30, 60] },
  );
  await Bun.sleep(200);
  expect(fetched).toHaveLength(3);
  // Never heard again without a pause, and the pause grows while the companion is not back.
  expect((fetched[1] ?? 0) - (fetched[0] ?? 0)).toBeGreaterThanOrEqual(25);
  expect((fetched[2] ?? 0) - (fetched[1] ?? 0)).toBeGreaterThanOrEqual(55);
  // Back, it says the list may have changed while it was away.
  expect(said).toEqual([LIST_CHANGED]);
  stop.abort();
  await watching;
});
