import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  Blocked,
  ensureServer,
  type Fetch,
  findRoot,
  findServer,
  initRoot,
  listen,
  RETRY_PAUSE_MS,
  showPage,
  WAIT_LEG_MS,
} from "../../src/cli/client.ts";
import { dataDir } from "../../src/server/start.ts";

let dir: string;
beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "sideco-client-")));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test("findRoot climbs to the nearest directory holding .sideco", () => {
  const root = join(dir, "repo");
  const deep = join(root, "src", "domain");
  mkdirSync(deep, { recursive: true });
  expect(findRoot(deep)).toBeUndefined();
  initRoot(root);
  expect(findRoot(deep)).toBe(root);
  expect(findRoot(root)).toBe(root);
});

test("findRoot names the workspace by its real path, so a symlinked cwd finds the same companion", () => {
  const root = join(dir, "repo");
  mkdirSync(join(root, "src"), { recursive: true });
  initRoot(root);
  symlinkSync(root, join(dir, "alias"));
  expect(findRoot(join(dir, "alias", "src"))).toBe(root);
});

/** Git as a fresh machine has it: no signing, no hooks from the user's configuration. */
const git = (cwd: string, ...args: string[]) =>
  Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd,
    env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
  });

/** A git repository at `path` with one commit, so worktrees can branch from it. */
function gitRepo(path: string): void {
  mkdirSync(path, { recursive: true });
  git(path, "init", "-q");
  git(path, "commit", "-q", "--allow-empty", "-m", "start");
}

test("findRoot from a worktree outside the clone finds the boards of the clone", () => {
  const clone = join(dir, "clone");
  gitRepo(clone);
  initRoot(clone);
  const away = join(dir, "away");
  git(clone, "worktree", "add", "-q", away);
  mkdirSync(join(away, "src"));
  expect(findRoot(join(away, "src"))).toBe(clone);
});

test("findRoot keeps two clones apart: a clone without boards finds none", () => {
  gitRepo(join(dir, "first"));
  initRoot(join(dir, "first"));
  gitRepo(join(dir, "second"));
  expect(findRoot(join(dir, "second"))).toBeUndefined();
});

test("findRoot of a directory that does not exist is undefined, not an exception", () => {
  expect(findRoot(join(dir, "nowhere", "deeper"))).toBeUndefined();
});

test("initRoot keeps session traces out of git, and leaves an edited .gitignore alone", () => {
  mkdirSync(join(dir, ".sideco"));
  initRoot(dir);
  const ignore = join(dir, ".sideco", ".gitignore");
  expect(readFileSync(ignore, "utf8")).toContain("sessions.jsonl\nserver.json\nsite/\n");
  expect(readFileSync(ignore, "utf8")).not.toContain("boards.jsonl");
  writeFileSync(ignore, "mine\n");
  initRoot(dir);
  expect(readFileSync(ignore, "utf8")).toBe("mine\n");
});

test("findServer is undefined without a note, and with a note that is not JSON", async () => {
  initRoot(dir);
  expect(await findServer(dir)).toBeUndefined();
  writeFileSync(join(dataDir(dir), "server.json"), "not json");
  expect(await findServer(dir)).toBeUndefined();
  writeFileSync(join(dataDir(dir), "server.json"), JSON.stringify({ url: 4747 }));
  expect(await findServer(dir)).toBeUndefined();
});

/** A workspace whose note points at a companion, and a fetch that fails the way `code` says. */
function noted(code: string): Fetch {
  initRoot(dir);
  writeFileSync(join(dataDir(dir), "server.json"), JSON.stringify({ url: "http://127.0.0.1:1" }));
  return (async () => {
    throw Object.assign(new TypeError(`${code}: Was there a typo in the url or port?`), { code });
  }) as unknown as Fetch;
}

/** A companion that answers its health note as `extra` says. */
function answering(extra: Record<string, unknown>): Fetch {
  initRoot(dir);
  writeFileSync(join(dataDir(dir), "server.json"), JSON.stringify({ url: "http://127.0.0.1:1" }));
  return (async () => Response.json({ name: "sideco", workspace: dir, ...extra })) as unknown as Fetch;
}

test("a companion says the links it serves: one older than /go/ gets the page's own links (T393)", async () => {
  expect((await findServer(dir, 50, answering({ links: "go" })))?.links).toBe("go");
  expect((await findServer(dir, 50, answering({})))?.links).toBe("hash");
});

test("a companion that is not there is simply not found", async () => {
  expect(await findServer(dir, 50, noted("ConnectionRefused"))).toBeUndefined();
});

test("a shell forbidden to reach the loopback says so, instead of 'not running'", async () => {
  const refused = findServer(dir, 50, noted("EPERM"));
  expect(refused).rejects.toBeInstanceOf(Blocked);
  expect(refused).rejects.toThrow(
    "this shell may not connect to the companion at http://127.0.0.1:1 (EPERM): a sandbox blocks local connections. Run this command outside the sandbox.",
  );
});

test("a blocked shell does not try to start a second companion, and answers at once", async () => {
  const started = performance.now();
  expect(ensureServer(dir, noted("EPERM"))).rejects.toBeInstanceOf(Blocked);
  await ensureServer(dir, noted("EPERM")).catch(() => {});
  expect(performance.now() - started).toBeLessThan(500);
  expect(JSON.parse(readFileSync(join(dataDir(dir), "server.json"), "utf8"))).toEqual({
    url: "http://127.0.0.1:1",
  });
});

test("a shell forbidden to listen does not wait for a companion that cannot start", async () => {
  initRoot(dir);
  const started = performance.now();
  const refused = ensureServer(dir, fetch, () => false);
  expect(refused).rejects.toBeInstanceOf(Blocked);
  expect(refused).rejects.toThrow(
    "this shell may not start the companion: a sandbox blocks local ports. Run this command outside the sandbox.",
  );
  await refused.catch(() => {});
  expect(performance.now() - started).toBeLessThan(500);
  expect(existsSync(join(dataDir(dir), "server.json"))).toBe(false);
});

test("showPage asks the companion to open its page, and takes any other answer as a no", async () => {
  const asked: string[] = [];
  const answering = (status: number, body: unknown): Fetch =>
    (async (input: string | URL | Request, init?: RequestInit) => {
      asked.push(`${init?.method} ${String(input)}`);
      return Response.json(body, { status });
    }) as Fetch;
  const url = "http://127.0.0.1:1";
  expect(await showPage({ url, fetch: answering(200, { opened: true }), links: "go" })).toBe(true);
  expect(asked).toEqual([`POST ${url}/api/open`]);
  expect(await showPage({ url, fetch: answering(200, { opened: false }), links: "go" })).toBe(false);
  // A companion from before this route answers 404; one out of reach throws.
  expect(await showPage({ url, fetch: answering(404, { error: "not found" }), links: "go" })).toBe(false);
  const unreachable = (async () => {
    throw new Error("connection refused");
  }) as unknown as Fetch;
  expect(await showPage({ url, fetch: unreachable, links: "go" })).toBe(false);
});

/** As long as an agent at rest is listened for. */
const REWAKE_LIKE_MS = 12 * 60 * 60 * 1000;

/** A companion whose long poll answers these outcomes in turn, and notes how long each call asked for. */
function polled(outcomes: string[], asked: number[]): Fetch {
  return (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    asked.push(Number(url.searchParams.get("timeout")));
    const outcome = outcomes.shift() ?? "timeout";
    return Response.json({ outcome, text: outcome === "passed" ? "The human passed you the turn." : "" });
  }) as Fetch;
}

test("listening longer than a request can stay open is done in legs, each short enough", async () => {
  const asked: number[] = [];
  const url = "http://127.0.0.1:1";
  const waited = await listen(
    { url, fetch: polled(["timeout", "timeout", "passed"], asked), links: "go" },
    "s1",
    540_000,
  );
  expect(waited).toEqual({ outcome: "passed", text: "The human passed you the turn." });
  expect(asked).toEqual([WAIT_LEG_MS, WAIT_LEG_MS, 540_000 - 2 * WAIT_LEG_MS]);
  // The runtime gives up on a request left silent for 360 s (measured, Bun 1.4.4): a leg ends well before.
  expect(WAIT_LEG_MS).toBeLessThan(300_000);
});

test("the listening never asks for a page: one that is not there, or reloads, must not end it (T568)", async () => {
  const watched: (string | null)[] = [];
  const fetch = (async (input: string | URL | Request) => {
    watched.push(new URL(String(input)).searchParams.get("watched"));
    return Response.json({ outcome: watched.length < 3 ? "timeout" : "passed", text: "" });
  }) as Fetch;
  const waited = await listen({ url: "http://127.0.0.1:1", fetch, links: "go" }, "s1", 3 * WAIT_LEG_MS);
  expect(waited.outcome).toBe("passed");
  expect(watched).toEqual([null, null, null]);
});

test("once parked, a companion out of reach is waited for as long as it takes, said once, then heard again (T547)", async () => {
  const url = "http://127.0.0.1:1";
  const pauses: number[] = [];
  const lost: string[] = [];
  // A clock that moves only as the listening rests: the time away is the pauses', never the machine's, which a
  // loaded machine stretched by a few milliseconds and the last pause with them (T675).
  let clock = 0;
  const now = (): number => clock;
  const rest = async (ms: number): Promise<void> => {
    clock += ms;
    pauses.push(ms);
  };
  /** Answers in turn; "down" is a companion out of reach, "broken" one that answers an error. */
  const companion = (answers: string[]): Fetch =>
    (async () => {
      const outcome = answers.shift() ?? "down";
      // A refusal takes a little real time, as over a socket: what the listening counts is the clock's.
      if (outcome === "down") await Bun.sleep(2);
      if (outcome === "down") throw new Error("connection refused");
      if (outcome === "broken") return Response.json({ error: "no such space" }, { status: 404 });
      return Response.json({ outcome, text: "" });
    }) as unknown as Fetch;
  const down = Array.from({ length: 20 }, () => "down");
  const onLost = () => void lost.push("lost");

  // Twenty pauses: five minutes, more than the two the listening gave a restart before.
  const heard = await listen(
    { url, fetch: companion(["timeout", ...down, "timeout", "down", "passed"]), links: "go" },
    "s1",
    REWAKE_LIKE_MS,
    { rest, now, onLost },
  );
  expect(heard.outcome).toBe("passed");
  expect(pauses).toHaveLength(21);
  expect(lost).toEqual(["lost", "lost"]);

  // Its time spent while the companion is away, the listening ends as at any time.
  pauses.length = 0;
  expect(
    await listen({ url, fetch: companion(["timeout"]), links: "go" }, "s1", WAIT_LEG_MS + 60_000, {
      rest,
      now,
    }),
  ).toEqual({ outcome: "timeout", text: "" });
  expect(pauses).toEqual([RETRY_PAUSE_MS, RETRY_PAUSE_MS, RETRY_PAUSE_MS, RETRY_PAUSE_MS]);

  // An old companion still holding the space answers an error while the new one starts: waited for as well.
  pauses.length = 0;
  expect(
    (
      await listen(
        { url, fetch: companion(["timeout", "broken", "passed"]), links: "go" },
        "s1",
        REWAKE_LIKE_MS,
        { rest, now },
      )
    ).outcome,
  ).toBe("passed");
  expect(pauses).toEqual([RETRY_PAUSE_MS]);

  // Out of reach, or answering an error, from the start: there is nothing to listen to.
  pauses.length = 0;
  await expect(
    listen({ url, fetch: companion([]), links: "go" }, "s1", REWAKE_LIKE_MS, { rest, now }),
  ).rejects.toThrow("refused");
  await expect(
    listen({ url, fetch: companion(["broken"]), links: "go" }, "s1", REWAKE_LIKE_MS, { rest, now }),
  ).rejects.toThrow("no such space");
  expect(pauses).toEqual([]);
});

test("a wake's first poll that fails is asked again, as once parked: started asleep, it no longer dies (T568)", async () => {
  const pauses: number[] = [];
  const lost: string[] = [];
  let calls = 0;
  // Out of reach twice, as a machine that sleeps again during the poll, then a hand-over.
  const fetch = (async () => {
    calls += 1;
    if (calls <= 2) throw new Error("connection refused");
    return Response.json({ outcome: "passed", text: "The human passed you the turn." });
  }) as unknown as Fetch;
  const heard = await listen({ url: "http://127.0.0.1:1", fetch, links: "go" }, "s1", REWAKE_LIKE_MS, {
    retryFirst: true,
    rest: async (ms) => void pauses.push(ms),
    onLost: () => void lost.push("lost"),
  });
  expect(heard.outcome).toBe("passed");
  expect(pauses).toEqual([RETRY_PAUSE_MS, RETRY_PAUSE_MS]);
  expect(lost).toEqual(["lost"]);
});

test("a companion started again elsewhere is found again: the listening follows it (T547)", async () => {
  const asked: number[] = [];
  const moved = { url: "http://127.0.0.1:2", fetch: polled(["passed"], asked), links: "go" as const };
  let first = true;
  const once = (async () => {
    if (!first) throw new Error("connection refused");
    first = false;
    return Response.json({ outcome: "timeout", text: "" });
  }) as unknown as Fetch;
  const heard = await listen({ url: "http://127.0.0.1:1", fetch: once, links: "go" }, "s1", REWAKE_LIKE_MS, {
    rest: async () => {},
    relocate: async () => moved,
  });
  expect(heard.outcome).toBe("passed");
  expect(asked).toHaveLength(1);
});

test("listening stops at its time, and at once when the session moves on", async () => {
  const asked: number[] = [];
  const url = "http://127.0.0.1:1";
  expect(await listen({ url, fetch: polled([], asked), links: "go" }, "s1", 300_000)).toEqual({
    outcome: "timeout",
    text: "",
  });
  expect(asked.reduce((sum, ms) => sum + ms, 0)).toBe(300_000);
  asked.length = 0;
  expect(
    (await listen({ url, fetch: polled(["released"], asked), links: "go" }, "s1", 540_000)).outcome,
  ).toBe("released");
  expect(asked).toHaveLength(1);
  asked.length = 0;
  expect((await listen({ url, fetch: polled([], asked), links: "go" }, "s1", 5_000)).outcome).toBe("timeout");
  expect(asked).toEqual([5_000]);
});
