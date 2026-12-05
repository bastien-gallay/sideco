/**
 * The token Cloudflare Access signs for every request it lets through a
 * shared space's door (T467). The companion believes it only when its team's
 * keys signed it, for the application's aud, and it has not expired: a header
 * any client can write is not enough.
 */

/** Which door to believe: the Access team (`<team>.cloudflareaccess.com`) and its application's aud. */
export interface Door {
  team: string;
  aud: string;
}

/** The public keys of a team, as its certs list them; `fresh` asks past the cache. */
export type KeysOf = (team: string, fresh?: boolean) => Promise<readonly JsonWebKey[]>;

/** The header Access writes its token in. */
export const ACCESS_TOKEN = "cf-access-jwt-assertion";

/** A key not seen yet asks the team again, but no more often than this: a stranger's tokens do not drive it. */
const ASK_AGAIN_MS = 60_000;
const RS256 = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };

/** The keys of each team, fetched on first need and kept; one fetch at a time; `clock` is a test's. */
export function accessKeys(fetcher: typeof fetch = fetch, clock: () => number = Date.now): KeysOf {
  const kept = new Map<string, { keys: Promise<readonly JsonWebKey[]>; at: number }>();
  return (team, fresh = false) => {
    const known = kept.get(team);
    if (known && (!fresh || clock() - known.at < ASK_AGAIN_MS)) return known.keys;
    // Certs out of reach keep the keys known, else let nobody in; asked again once a minute at most.
    const keys = certs(fetcher, team).catch(() => known?.keys ?? []);
    kept.set(team, { keys, at: clock() });
    // No keys at all are not kept: a team set right after a wrong one is asked again at once.
    void keys.then((list) => {
      if (list.length === 0 && kept.get(team)?.keys === keys) kept.delete(team);
    });
    return keys;
  };
}

async function certs(fetcher: typeof fetch, team: string): Promise<readonly JsonWebKey[]> {
  const response = await fetcher(`https://${team}.cloudflareaccess.com/cdn-cgi/access/certs`, {
    signal: AbortSignal.timeout(5000),
  });
  const { keys } = (await response.json()) as { keys?: unknown };
  if (!response.ok || !Array.isArray(keys)) throw new Error(`no keys (HTTP ${response.status})`);
  return keys as JsonWebKey[];
}

/** Who signed in through the door: what Access says of them. */
export interface Signer {
  /** The person's e-mail; a service token has none. */
  email?: string;
}

/** The person `token` names, if the door's team signed it, for its aud, and it is still in time; else undefined (T315). */
export async function signerOf(
  token: string | null,
  door: Door,
  keys: KeysOf,
  now = Date.now(),
): Promise<Signer | undefined> {
  const claims = await verified(token, door, keys, now);
  if (!claims) return undefined;
  return typeof claims.email === "string" ? { email: claims.email } : {};
}

/** The claims of `token`, when the door's team signed it, for its aud, and it is still in time. */
async function verified(
  token: string | null,
  door: Door,
  keys: KeysOf,
  now: number,
): Promise<Record<string, unknown> | undefined> {
  const [head, body, signature] = token?.split(".") ?? [];
  if (!head || !body || !signature) return undefined;
  const header = decoded(head);
  const claims = decoded(body);
  if (header?.alg !== "RS256" || typeof header.kid !== "string" || !claims) return undefined;
  if (!inTime(claims, now) || !forDoor(claims, door)) return undefined;
  const key = await keyOf(door.team, header.kid, keys);
  if (!key) return undefined;
  try {
    const imported = await crypto.subtle.importKey("jwk", key, RS256, false, ["verify"]);
    const signed = await crypto.subtle.verify(
      RS256.name,
      imported,
      Buffer.from(signature, "base64url"),
      new TextEncoder().encode(`${head}.${body}`),
    );
    return signed ? claims : undefined;
  } catch {
    return undefined;
  }
}

async function keyOf(team: string, kid: string, keys: KeysOf): Promise<JsonWebKey | undefined> {
  const withKid = (list: readonly JsonWebKey[]) => list.find((key) => (key as { kid?: unknown }).kid === kid);
  return withKid(await keys(team)) ?? withKid(await keys(team, true));
}

function inTime(claims: Record<string, unknown>, now: number): boolean {
  const seconds = now / 1000;
  if (typeof claims.exp !== "number" || claims.exp <= seconds) return false;
  return typeof claims.nbf !== "number" || claims.nbf <= seconds;
}

function forDoor(claims: Record<string, unknown>, door: Door): boolean {
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  return claims.iss === `https://${door.team}.cloudflareaccess.com` && aud.includes(door.aud);
}

function decoded(part: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}
