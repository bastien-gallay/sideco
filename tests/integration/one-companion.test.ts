/**
 * One companion per home (T494): two commands that start it at the same moment
 * get the same one, and `sideco stop` stops every companion that holds a project.
 * Through the real binary, as the hooks of two sessions start it.
 */
import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Ran, ran } from "../ran.ts";

const SIDECO = join(import.meta.dir, "..", "..", "bin", "sideco");
const DEADLINE_MS = 25_000;

function sideco(args: string[], cwd: string, home: string): Promise<Ran> {
  return ran([SIDECO, ...args], {
    cwd,
    env: {
      ...process.env,
      SIDECO_HOME: home,
      SIDECO_PORT: "0",
      SIDECO_SESSION: "",
      SIDECO_BOARD: "",
      SIDECO_LANG: "",
      BROWSER: "true",
    },
    deadlineMs: DEADLINE_MS,
  });
}

test(
  "two commands starting the companion at once share one; stop stops it (T494)",
  async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "sideco-one-")));
    const home = join(dir, ".home");
    const [shop, blog] = ["shop", "blog"].map((name) => {
      const root = join(dir, name);
      mkdirSync(join(root, ".sideco"), { recursive: true });
      return root;
    }) as [string, string];
    const [first, second] = await Promise.all([sideco(["url"], shop, home), sideco(["url"], blog, home)]);
    expect(`${first.code} ${first.err}`).toBe("0 ");
    expect(`${second.code} ${second.err}`).toBe("0 ");
    expect(new URL(first.out).origin).toBe(new URL(second.out).origin);
    expect((await sideco(["stop"], shop, home)).code).toBe(0);
    await expect(fetch(`${new URL(first.out).origin}/health`)).rejects.toThrow();
  },
  DEADLINE_MS * 3,
);
