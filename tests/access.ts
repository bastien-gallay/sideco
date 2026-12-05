/** A Cloudflare Access team of the tests' own: its keys, and the tokens it signs (T467). */

export const TEAM = "amis";
export const AUD = "4714c1358e65fe4b408ad6d432a5f878f08194bdb4752441fd56faefa9b2b6f2";

const b64url = (bytes: ArrayBuffer | Uint8Array): string =>
  Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).toString("base64url");
const part = (value: unknown): string => b64url(new TextEncoder().encode(JSON.stringify(value)));

/** An RSA key pair as Access holds one, its public half as its certs list it. */
export async function accessKey(
  kid: string,
): Promise<{ jwk: JsonWebKey & { kid: string }; sign: CryptoKey }> {
  const pair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid };
  return { jwk, sign: pair.privateKey };
}

/** A token as Access writes it in Cf-Access-Jwt-Assertion; `claims` overrides the good ones. */
export async function accessToken(
  key: { jwk: { kid: string }; sign: CryptoKey },
  claims: Record<string, unknown> = {},
  now = Date.now(),
): Promise<string> {
  const head = part({ alg: "RS256", kid: key.jwk.kid, typ: "JWT" });
  const body = part({
    aud: [AUD],
    email: "ami@example.org",
    iss: `https://${TEAM}.cloudflareaccess.com`,
    iat: Math.floor(now / 1000) - 60,
    exp: Math.floor(now / 1000) + 3600,
    ...claims,
  });
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key.sign,
    new TextEncoder().encode(`${head}.${body}`),
  );
  return `${head}.${body}.${b64url(signature)}`;
}
