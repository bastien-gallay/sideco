/**
 * The guard every request meets first: the companion listens on the loopback
 * interface, and still refuses what a web page on another origin could have
 * made the browser send.
 */

/** Refuses what a foreign web page could trigger: a rebound host name, or a cross-origin write. */
export function guard(request: Request, url: URL): Response | undefined {
  const allowed = new Set([`127.0.0.1:${url.port}`, `localhost:${url.port}`]);
  if (!allowed.has(request.headers.get("host") ?? "")) return refusal("unexpected host", 403);
  const origin = request.headers.get("origin");
  if (origin !== null && !allowed.has(origin.replace(/^http:\/\//, "")))
    return refusal("cross-origin request refused", 403);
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
