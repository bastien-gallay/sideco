/**
 * Where the companion listens (T497): 127.0.0.1 unless SIDECO_HOST says
 * otherwise, as in a container that publishes its port on the machine's
 * loopback. Wherever it listens, the guard still refuses a foreign Host.
 */
import { afterEach, expect, test } from "bun:test";
import { guard } from "../../src/server/guard.ts";
import { listenWith } from "../../src/server/http.ts";

const handle = async (request: Request): Promise<Response> =>
  guard(request, new URL(request.url)) ?? new Response("ok");
let server: ReturnType<typeof Bun.serve> | undefined;
afterEach(() => server?.stop(true));

test("the companion listens on the loopback by default", () => {
  server = listenWith(handle, 0);
  expect(server.hostname).toBe("127.0.0.1");
});

test("on every interface, a foreign Host is still refused", async () => {
  server = listenWith(handle, 0, "0.0.0.0");
  expect(server.hostname).toBe("0.0.0.0");
  const at = `http://127.0.0.1:${server.port}/`;
  expect((await fetch(at)).status).toBe(200);
  const foreign = await fetch(at, { headers: { host: `evil.example:${server.port}` } });
  expect(foreign.status).toBe(403);
  expect(await foreign.json()).toEqual({ error: "unexpected host" });
});
