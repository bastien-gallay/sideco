/**
 * The companion's answers, as every route says them: never cached, never read as another type. Its JSON, out of
 * http.ts, which grew past its size (T542); its pages, which run only their own inline scripts (T544).
 */
import { createHash } from "node:crypto";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

export function json(body: unknown, status = 200): Response {
  return sent(JSON.stringify(body), status);
}

/** JSON already said, as the page that asked may read it. */
export function sent(text: string, status = 200): Response {
  return new Response(text, { status, headers: JSON_HEADERS });
}

/** A page the companion writes, allowed its own inline scripts by their hash, and nothing from elsewhere (T544). */
export function page(html: string): Response {
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": policyOf(html),
    },
  });
}

const INLINE_SCRIPT = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
const hashOf = (script: string): string => `'sha256-${createHash("sha256").update(script).digest("base64")}'`;

/** The last page's policy: the page is the same until the companion restarts, and its script weighs a megabyte. */
let last = { html: "", policy: "" };

/**
 * What a page may load. Its styles stay inline: the drawings carry `style` attributes. Images are its own, or
 * the data and blob addresses an export builds; the stream's worker is its own.
 */
export function policyOf(html: string): string {
  if (last.html === html) return last.policy;
  const scripts = [...html.matchAll(INLINE_SCRIPT)].map((found) => hashOf(found[1] ?? ""));
  const policy = [
    "default-src 'self'",
    `script-src ${scripts.length > 0 ? scripts.join(" ") : "'none'"}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join("; ");
  last = { html, policy };
  return policy;
}
