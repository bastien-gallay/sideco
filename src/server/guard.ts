/**
 * The guard every request meets first: the companion listens on the loopback
 * interface, and still refuses what a web page on another origin could have
 * made the browser send.
 */

/**
 * Refuses what a foreign web page could trigger: a rebound host name, or a
 * cross-origin write. `publicHost`, when a space is shared (T466), comes in too, over https.
 */
export function guard(request: Request, url: URL, publicHost?: string): Response | undefined {
  const local = [`127.0.0.1:${url.port}`, `localhost:${url.port}`];
  const origins = local.map((host) => `http://${host}`);
  if (publicHost) origins.push(`https://${publicHost}`);
  if (![...local, publicHost].includes(request.headers.get("host") ?? ""))
    return refusal("unexpected host", 403);
  const origin = request.headers.get("origin");
  if (origin !== null && !origins.includes(origin)) return refusal("cross-origin request refused", 403);
  if (
    request.method === "POST" &&
    !(request.headers.get("content-type") ?? "").startsWith("application/json")
  ) {
    return refusal("send JSON", 415);
  }
  return undefined;
}

function refusal(error: string, status: number): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}
