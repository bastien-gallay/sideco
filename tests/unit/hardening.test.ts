/**
 * What a stranger writes stays words (T544), in depth: every character that
 * means markup is escaped, the companion's pages run only their own scripts,
 * its JSON is never read as anything else, and a text loses the characters
 * that would hide or turn what it shows.
 */
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initRoot } from "../../src/cli/client.ts";
import { text } from "../../src/domain/command-fields.ts";
import { esc } from "../../src/domain/render/escape.ts";
import { policyOf } from "../../src/server/answers.ts";
import { Guide, going } from "../../src/server/go.ts";
import { companion, Spaces } from "../../src/server/spaces.ts";
import { workspaces } from "../../src/server/start.ts";
import { writingOf } from "../../src/server/typing.ts";

const BASE = "http://127.0.0.1:1";
const SCRIPT = "console.log('the page')";
const PAGE = {
  html: `<!doctype html><title>t</title><script type="module">${SCRIPT}</script>`,
  build: "0123456789abcdef",
  worker: "/* worker */",
};

const sha = (script: string) => `'sha256-${createHash("sha256").update(script).digest("base64")}'`;

function space() {
  const root = initRoot(join(realpathSync(mkdtempSync(join(tmpdir(), "sideco-hardening-"))), "shop"));
  const spaces = new Spaces({ page: PAGE, base: BASE, dataDir: (dir) => join(dir, ".sideco") });
  const handle = companion(spaces);
  const id = workspaces()[root] ?? "";
  spaces.of(root);
  return (path: string) =>
    handle(new Request(`${BASE}/w/${id}${path}`, { headers: { host: "127.0.0.1:1" } }));
}

describe("what a stranger writes stays words (T544)", () => {
  test("every character that means markup is escaped, the apostrophe too", () => {
    expect(esc(`<a href='x' title="y">&</a>`)).toBe(
      "&lt;a href=&#39;x&#39; title=&quot;y&quot;&gt;&amp;&lt;/a&gt;",
    );
  });

  test("the page runs its own script, by its hash, and nothing else", async () => {
    const answer = await space()("/");
    const policy = answer.headers.get("content-security-policy") ?? "";
    expect(policy).toContain(`script-src ${sha(SCRIPT)}`);
    expect(policy).not.toContain("'unsafe-inline' 'sha256");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("base-uri 'none'");
    expect(answer.headers.get("x-content-type-options")).toBe("nosniff");
  });

  test("the tab a link opens runs only its own script", async () => {
    const guide = new Guide();
    guide.send = async () => true;
    const ws = { boards: [{ id: "b", elements: [], edges: [], notes: [] }] } as never;
    const answer = await going(guide, ws, "b", "/w/x", "en");
    const html = await answer.text();
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
    expect(answer.headers.get("content-security-policy")).toContain(`script-src ${sha(script)}`);
  });

  test("a JSON answer is never read as anything else", async () => {
    const answer = await space()("/api/workspace");
    expect(answer.headers.get("x-content-type-options")).toBe("nosniff");
  });

  test("a text loses what would hide or turn what it shows, and keeps its tabs and lines", () => {
    const typed = "a‮b⁦c⁩\u0007d\u001B[31m\te\nf\r\ng\u0085h‏i";
    expect(text({ t: typed }, "t", 100)).toBe("abcd[31m\te\nf\r\ngh‏i");
  });

  test("a script's hash is the one the browser takes, after its parser made every line break a line feed", () => {
    expect(policyOf("<script>a\r\nb\rc</script>")).toContain(`script-src ${sha("a\nb\nc")}`);
  });

  test("where a person writes is said to the agent without what would hide or turn it", () => {
    expect(writingOf({ board: "b\u202E", what: "reply", on: "N1\u001B[31m" })).toEqual({
      board: "b",
      what: "reply",
      on: "N1[31m",
    });
  });
});
