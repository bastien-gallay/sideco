import { beforeEach, expect, test } from "bun:test";
import {
  counted,
  countGesture,
  listenVia,
  markVia,
  resetUsage,
  sendCounts,
  viaNow,
} from "../../src/web/usage.ts";

beforeEach(() => resetUsage());

test("the via is the last key, click or menu of the second before a command (T576)", () => {
  const page = new EventTarget();
  listenVia(page, () => 1000);
  expect(viaNow(1000)).toBeUndefined();
  page.dispatchEvent(new Event("keydown"));
  expect(viaNow(1500)).toBe("key");
  page.dispatchEvent(new Event("contextmenu"));
  expect(viaNow(1500)).toBe("menu");
  expect(viaNow(2500)).toBeUndefined();
  markVia("drag", 3000);
  expect(viaNow(3100)).toBe("drag");
});

test("the page's keys it takes are counted by name and sent in one batch; off, they are dropped and nothing is posted (T576)", async () => {
  const keys = counted({ find: () => true, keys: () => undefined, send: () => false });
  keys.send();
  keys.find();
  keys.find();
  keys.keys();
  countGesture("page.send");
  const sent: unknown[] = [];
  let on = true;
  const companion = async (_: string, init: RequestInit) => {
    if (init.method === "GET") return Response.json({ on });
    sent.push(JSON.parse(String(init.body)));
    return new Response(null, { status: 204 });
  };
  await sendCounts(companion);
  expect(sent).toEqual([{ counts: { "page.find": 2, "page.keys": 1, "page.send": 1 } }]);
  await sendCounts(companion);
  expect(sent).toHaveLength(1);
  on = false;
  keys.find();
  await sendCounts(companion);
  on = true;
  keys.find();
  await sendCounts(companion);
  expect(sent).toEqual([
    { counts: { "page.find": 2, "page.keys": 1, "page.send": 1 } },
    { counts: { "page.find": 1 } },
  ]);
});
