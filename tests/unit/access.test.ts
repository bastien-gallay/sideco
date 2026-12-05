/**
 * The token Cloudflare Access signs for each request it lets through (T467):
 * the companion believes it only signed by its team's keys, for the
 * application's aud, from its team, and not expired.
 */
import { describe, expect, test } from "bun:test";
import { accessKeys, type KeysOf, signerOf } from "../../src/server/access.ts";
import { AUD, accessKey, accessToken, TEAM } from "../access.ts";

const DOOR = { team: TEAM, aud: AUD };
/** Whether the door let the token in, whoever it names. */
const signedIn = async (token: string | null, door: typeof DOOR, keys: KeysOf, now?: number) =>
  (await signerOf(token, door, keys, now)) !== undefined;

describe("a token from Cloudflare Access (T467)", async () => {
  const key = await accessKey("k1");
  const keys = async () => [key.jwk];

  test("signed by the team, for the aud, in time: in", async () => {
    expect(await signedIn(await accessToken(key), DOOR, keys)).toBe(true);
  });

  test("the token names who signed in: its e-mail, when it has one (T315)", async () => {
    expect(await signerOf(await accessToken(key), DOOR, keys)).toEqual({ email: "ami@example.org" });
    expect(await signerOf(await accessToken(key, { email: undefined }), DOOR, keys)).toEqual({});
    expect(await signerOf(await accessToken(key, { email: 42 }), DOOR, keys)).toEqual({});
  });

  test("absent, malformed, signed by another key, expired, for another aud or team: out", async () => {
    const other = await accessKey("k1");
    const now = Date.now();
    for (const token of [
      null,
      "",
      "not.a.token",
      await accessToken(other),
      await accessToken(key, { exp: Math.floor(now / 1000) - 1 }),
      await accessToken(key, { nbf: Math.floor(now / 1000) + 600 }),
      await accessToken(key, { aud: ["another-aud"] }),
      await accessToken(key, { iss: "https://others.cloudflareaccess.com" }),
    ])
      expect([token?.slice(0, 12), await signedIn(token, DOOR, keys, now)]).toEqual([
        token?.slice(0, 12),
        false,
      ]);
  });

  test("a token whose alg is not RS256 is refused, whatever it says", async () => {
    const [, body] = (await accessToken(key)).split(".");
    const none = `${Buffer.from(JSON.stringify({ alg: "none", kid: "k1" })).toString("base64url")}.${body}.`;
    expect(await signedIn(none, DOOR, keys)).toBe(false);
  });

  test("the team's keys are fetched once, and again for a key not seen yet, at most once a minute", async () => {
    const turned = await accessKey("k2");
    const asked: string[] = [];
    let served = [key.jwk];
    const fetcher = async (url: string) => {
      asked.push(url);
      return Response.json({ keys: served });
    };
    let clock = 0;
    const cached = accessKeys(fetcher as typeof fetch, () => clock);
    expect(await signedIn(await accessToken(key), DOOR, cached)).toBe(true);
    expect(await signedIn(await accessToken(key), DOOR, cached)).toBe(true);
    expect(asked).toEqual([`https://${TEAM}.cloudflareaccess.com/cdn-cgi/access/certs`]);
    served = [key.jwk, turned.jwk];
    clock += 60_000;
    // An unknown key asks again, but not more than once a minute: a stranger's tokens do not drive it.
    expect(await signedIn(await accessToken(turned), DOOR, cached)).toBe(true);
    expect(asked).toHaveLength(2);
    const stranger = await accessKey("k3");
    expect(await signedIn(await accessToken(stranger), DOOR, cached)).toBe(false);
    expect(await signedIn(await accessToken(stranger), DOOR, cached)).toBe(false);
    expect(asked).toHaveLength(2);
    clock += 60_000;
    expect(await signedIn(await accessToken(stranger), DOOR, cached)).toBe(false);
    expect(asked).toHaveLength(3);
  });

  test("an error from the certs keeps the keys already known", async () => {
    let failing = false;
    let clock = 0;
    const fetcher = async () =>
      failing ? Response.json({ error: "busy" }, { status: 503 }) : Response.json({ keys: [key.jwk] });
    const cached = accessKeys(fetcher as unknown as typeof fetch, () => clock);
    expect(await signedIn(await accessToken(key), DOOR, cached)).toBe(true);
    failing = true;
    clock += 60_000;
    // A stranger's unknown key makes it ask again, and the answer is an error.
    expect(await signedIn(await accessToken(await accessKey("k9")), DOOR, cached)).toBe(false);
    expect(await signedIn(await accessToken(key), DOOR, cached)).toBe(true);
  });

  test("a team that gave no keys is asked again at once, once set right (T315)", async () => {
    let asked = 0;
    const fetcher = async () => {
      asked += 1;
      return asked === 1
        ? Response.json({ error: "no such team" }, { status: 404 })
        : Response.json({ keys: [key.jwk] });
    };
    const keysOf = accessKeys(fetcher as unknown as typeof fetch, () => 0);
    expect(await keysOf(TEAM, true)).toEqual([]);
    expect(await keysOf(TEAM, true)).toEqual([key.jwk]);
  });

  test("certs that cannot be fetched let nobody in", async () => {
    const down = accessKeys((async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch);
    expect(await signedIn(await accessToken(key), DOOR, down)).toBe(false);
  });
});
