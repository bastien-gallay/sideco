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

/**
 * A page the companion writes, or one it serves as published, allowed its own inline scripts by their hash, and
 * nothing from elsewhere (T544).
 */
export function page(html: string, type = "text/html; charset=utf-8"): Response {
  return new Response(html, {
    headers: {
      "content-type": type,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": policyOf(html),
    },
  });
}

const INLINE_SCRIPT = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
/** A script's hash as the browser takes it: after its parser made every line break a line feed, and NUL U+FFFD. */
const hashOf = (script: string): string => {
  const parsed = script.replace(/\r\n?/g, "\n").replaceAll("\0", "\uFFFD");
  return `'sha256-${createHash("sha256").update(parsed).digest("base64")}'`;
};

/** The policies of the pages last served: a page is the same until the companion restarts, and weighs a megabyte. */
const policies = new Map<string, string>();
const KEPT_POLICIES = 8;

/**
 * What a page may load. Its styles stay inline: the drawings carry `style` attributes. Images are its own, or
 * the data and blob addresses an export builds; the stream's worker is its own.
 */
export function policyOf(html: string): string {
  const known = policies.get(html);
  if (known !== undefined) return known;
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
  if (policies.size >= KEPT_POLICIES) policies.delete(policies.keys().next().value ?? "");
  policies.set(html, policy);
  return policy;
}
