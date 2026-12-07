import { beforeEach, describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { asBoardId, asElementId } from "../../src/domain/ids.ts";
import { goLink } from "../../src/domain/links.ts";
import { type Handler, handler } from "../../src/server/http.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { frames } from "../sse.ts";
import { T0 } from "../support.ts";

const BASE = "http://127.0.0.1:1";
const PREFIX = "/w/projet-1";
let hub: Hub;
let handle: Handler;

beforeEach(() => {
  hub = new Hub(memoryJournal(), () => new Date(T0));
  handle = handler({
    hub,
    page: { html: "", build: "b", worker: "" },
    root: "/repo",
    siteDir: "/repo/site",
    prefix: PREFIX,
    goWaitMs: 200,
  });
  hub.dispatch(
    parseBatch('board new "Commande" --id commande\nadd event "Payée" --col 1', "commande").map(parseCommand),
    {
      actor: "human",
    },
  );
});

const request = (method: string, path: string, body?: unknown): Promise<Response> =>
  handle(
    new Request(`${BASE}${PREFIX}${path}`, {
      method,
      headers: { host: "127.0.0.1:1", "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );

/** A page following the stream, its replay and presence read. */
async function openPage() {
  const page = frames(await request("GET", "/api/events?snapshot=1"));
  await page.next();
  await page.next();
  return page;
}

describe("a link that sends the open page to a card (T378)", () => {
  test("the link a reply gives names the board, then the card", () => {
    const board = asBoardId("commande");
    if (!board) throw new Error("not a board id");
    expect(goLink(board, asElementId("E1"))).toBe("go/commande/E1");
    expect(goLink(board)).toBe("go/commande");
  });

  test("no page open: the link opens the card itself", async () => {
    const response = await request("GET", "/go/commande/E1");
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`${PREFIX}/#/b/commande/E1`);
    expect((await request("GET", "/go/commande")).headers.get("location")).toBe(`${PREFIX}/#/b/commande`);
  });

  test("a link to nothing there leads to the space", async () => {
    expect((await request("GET", "/go/commande/E9")).headers.get("location")).toBe(`${PREFIX}/`);
    expect((await request("GET", "/go/nulle-part/E1")).headers.get("location")).toBe(`${PREFIX}/`);
  });

  test("the open page is told, says it went, and the link's tab closes", async () => {
    const page = await openPage();
    const going = request("GET", "/go/commande/E1");
    const told = await page.next();
    expect(told).toMatchObject({ event: "go", data: { board: "commande", card: "E1" } });
    const { nonce } = told.data as { nonce: string };
    expect((await request("POST", "/api/go-ack", { nonce, shown: true })).status).toBe(200);
    const response = await going;
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("window.close()");
    expect(html).toContain(`${PREFIX}/#/b/commande/E1`);
    await page.close();
  });

  test("a page that never says it went, asleep or gone, leaves the card to the link's tab", async () => {
    const page = await openPage();
    const response = await request("GET", "/go/commande/E1");
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`${PREFIX}/#/b/commande/E1`);
    await page.close();
  });

  test("a link to a note: its board and the note, gone or not, for the page to open or say (T406)", async () => {
    const response = await request("GET", "/go/commande/N7");
    expect(response.headers.get("location")).toBe(`${PREFIX}/#/b/commande/N7`);
    const page = await openPage();
    const going = request("GET", "/go/commande/N7");
    expect(await page.next()).toMatchObject({ event: "go", data: { board: "commande", note: "N7" } });
    await page.close();
    await going;
  });

  test("a page out of sight says so: the link's tab shows the card itself, at once (T518)", async () => {
    const page = await openPage();
    const going = request("GET", "/go/commande/E1");
    const { nonce } = (await page.next()).data as { nonce: string };
    // Answered in time (a late word finds no link waiting), and out of sight: not the tab that closes.
    expect((await request("POST", "/api/go-ack", { nonce, shown: false })).status).toBe(200);
    const response = await going;
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`${PREFIX}/#/b/commande/E1`);
    await page.close();
  });

  test("of two pages told, one in sight wins over one out of sight that answered first (T518)", async () => {
    const [first, second] = [await openPage(), await openPage()];
    const going = request("GET", "/go/commande/E1");
    const { nonce } = (await first.next()).data as { nonce: string };
    await second.next();
    expect((await request("POST", "/api/go-ack", { nonce, shown: false })).status).toBe(200);
    expect((await request("POST", "/api/go-ack", { nonce, shown: true })).status).toBe(200);
    expect((await going).status).toBe(200);
    await first.close();
    await second.close();
  });

  test("an answer for no link asked, or that does not say whether the page is in sight, is refused", async () => {
    expect((await request("POST", "/api/go-ack", { nonce: "nope", shown: true })).status).toBe(404);
    const page = await openPage();
    const going = request("GET", "/go/commande/E1");
    const { nonce } = (await page.next()).data as { nonce: string };
    expect((await request("POST", "/api/go-ack", { nonce, shown: "false" })).status).toBe(404);
    expect((await request("POST", "/api/go-ack", { nonce })).status).toBe(404);
    await going;
    await page.close();
  });
});
