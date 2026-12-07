/** The companion's JSON answers, as every route says them: never cached. Out of http.ts, which grew past its size (T542). */

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

export function json(body: unknown, status = 200): Response {
  return sent(JSON.stringify(body), status);
}

/** JSON already said, as the page that asked may read it. */
export function sent(text: string, status = 200): Response {
  return new Response(text, { status, headers: JSON_HEADERS });
}
