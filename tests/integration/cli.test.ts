/**
 * The agent's day, through the real binary and a real companion on a real port:
 * what `tests/unit` cannot see (process start-up, the server note, stdin, exit codes).
 */
import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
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
import { basename, join } from "node:path";
import { dataDir, workspaces } from "../../src/server/start.ts";
import { type Ran, ran } from "../ran.ts";
import { LANED_MAP } from "../support.ts";

const SIDECO = join(import.meta.dir, "..", "..", "bin", "sideco");

/** Longer than the longest wait a test asks for (20 s): past it, the command is stopped and named (T396). */
const DEADLINE_MS = 25_000;

/**
 * Each step here is a real process of the real binary, 0.15 s on a quiet machine
 * and up to a second under load (T475: load 10 to 22, the longest test took 8.4 s).
 * Bun's 5 s, meant for work in one process, cut tests that were only slow, and a
 * test cut goes on running and spoils the ones after it. A test is given just
 * past the deadline of the command it runs: one that hangs is stopped and named
 * by that deadline first, never cut short in silence.
 */
setDefaultTimeout(DEADLINE_MS + 5_000);

function sideco(
  args: string[],
  options: { stdin?: string; env?: Record<string, string>; cwd: string },
): Promise<Ran> {
  return ran([SIDECO, ...args], {
    cwd: options.cwd,
    env: {
      ...process.env,
      SIDECO_PORT: "0",
      SIDECO_SESSION: "",
      SIDECO_BOARD: "",
      SIDECO_ACTOR: "",
      SIDECO_LANG: "",
      // No test opens a real browser window: the opener is a command that does nothing.
      BROWSER: "true",
      // These tests may themselves run inside a Claude Code session: start from an attended one.
      CLAUDE_CODE_SESSION_ATTENDED: "1",
      CLAUDE_CODE_ENTRYPOINT: "cli",
      // Whether agy is on this machine changes what open says: none, unless a test names one.
      SIDECO_AGY: "",
      ...options.env,
    },
    stdin: options.stdin,
    deadlineMs: DEADLINE_MS,
  });
}

/** A bare start of the launcher on a quiet machine (T475): what the 1.5 s of Claude Code already holds of it. */
const QUIET_START_MS = 150;

/**
 * A home of its own for a project: its own companion, as on another machine.
 * What a companion is started with (a browser, a language, a grace) is its own,
 * not that of a project the shared companion serves.
 */
const apartHome = (dir: string) => ({ SIDECO_HOME: join(dir, ".home") });

/**
 * Waits until `check` gives something, asking every 50 ms: the one way these
 * tests wait (T476). A load makes it later, never wrong; past `ms`, it fails and says what it waited for.
 */
async function until<T>(check: () => T | Promise<T>, what: string, ms = 10_000): Promise<NonNullable<T>> {
  for (const end = Date.now() + ms; ; await Bun.sleep(50)) {
    const got = await check();
    if (got) return got as NonNullable<T>;
    if (Date.now() > end) throw new Error(`waited ${ms} ms for ${what}`);
  }
}

/** The board most tests start from: an order placed, Client, Passer commande, Commande passée, Réserver le stock. */
const COMMANDE = `board new "Passage de commande" --format event-storming
add actor "Client" --col 1
add command "Passer commande" --col 1
add event "Commande passée" --col 1
add policy "Réserver le stock" --col 2
link C1 E1
link E1 R1
`;

/** One test's project: its folder, its journal, and the companion that serves it with the others. */
interface Project {
  cwd: string;
  /** Where its journal is. */
  data: string;
  run(args: string[], options?: { stdin?: string; env?: Record<string, string> }): Promise<Ran>;
  /** The page's address, read where the companion writes it: a restart may change it. */
  url(): string;
  /** What the page does when the human edits: a batch posted as `human`. */
  human(...commands: object[]): Promise<Response>;
  /**
   * Its Claude Code session. A session speaks for one project on the companion they all share,
   * and a real one has an id of its own: so has each test's.
   */
  session: string;
  /** A hook of Claude Code, as it calls them: in `session` unless the payload names another. */
  hook(payload: object, env?: Record<string, string>, rewake?: boolean): Promise<Ran>;
  /** Until a wait, or a parked hook, is listening on the companion, as `/health` says. */
  listened(): Promise<void>;
}

const made: string[] = [];

/**
 * A project of its own for one test, made with `script` (none: initialised only).
 * Each test makes the state it reads: it passes alone, and no test spoils another (T476).
 * The projects share this run's companion, as a machine's projects do: one more costs an init.
 */
async function project(script = ""): Promise<Project> {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), "sideco-cli-")));
  made.push(cwd);
  const run: Project["run"] = (args, options = {}) => sideco(args, { ...options, cwd });
  expect((await run(["init"])).code).toBe(0);
  if (script) expect(await run(["apply"], { stdin: script })).toMatchObject({ code: 0, err: "" });
  const url = (): string =>
    (JSON.parse(readFileSync(join(dataDir(cwd), "server.json"), "utf8")) as { url: string }).url;
  // Short enough that `status` and `sessions` print it whole; mkdtemp's random suffix keeps it apart.
  const session = `s${basename(cwd).slice(-6)}`;
  return {
    cwd,
    session,
    data: dataDir(cwd),
    run,
    url,
    human: (...commands) =>
      fetch(`${url()}/api/commands`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ actor: "human", commands }),
      }),
    hook: (payload, env = {}, rewake = false) =>
      run(rewake ? ["hook", "--rewake"] : ["hook"], {
        stdin: JSON.stringify({ session_id: session, cwd, ...payload }),
        env,
      }),
    listened: async () => {
      await until(
        async () =>
          (((await (await fetch(`${url()}/health`)).json()) as { listening?: number }).listening ?? 0) > 0,
        "something to listen on the companion",
      );
    },
  };
}

/** A folder that is no workspace. */
function bareFolder(): string {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), "sideco-bare-")));
  made.push(cwd);
  return cwd;
}

afterAll(async () => {
  // The companion this run started serves every project: one stop ends it.
  // From a project it serves, not from a bare folder or one whose test closed it.
  const served = made.find((dir) => existsSync(join(dataDir(dir), "server.json")));
  if (served) await sideco(["stop"], { cwd: served });
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

describe("a workspace", () => {
  test("outside one, a command says how to make one", async () => {
    const result = await sideco(["boards"], { cwd: bareFolder() });
    expect(result.code).toBe(1);
    expect(result.err).toBe("sideco: no Sideco workspace here or above; run `sideco init` or `sideco open`");
  });

  test("a hook outside a workspace is silent and harmless", async () => {
    const cwd = bareFolder();
    const stdin = JSON.stringify({
      session_id: "s1",
      cwd,
      hook_event_name: "UserPromptSubmit",
      prompt: "bonjour",
    });
    expect(await sideco(["hook"], { cwd, stdin })).toEqual({
      code: 0,
      out: "",
      err: "",
    });
  });

  test("init creates it under the home of Sideco, leaving the project's folder as it was", async () => {
    const cwd = bareFolder();
    const result = await sideco(["init"], { cwd });
    expect(result).toEqual({ code: 0, out: `workspace ready: ${dataDir(cwd)}`, err: "" });
    expect(dataDir(cwd).startsWith(process.env.SIDECO_HOME ?? "?")).toBe(true);
    expect(existsSync(join(cwd, ".sideco"))).toBe(false);
    expect((await sideco(["status"], { cwd })).out).toContain("server     not running");
  });

  test("status says what the journal weighs and how long reading it took, which is what a start costs", async () => {
    const { run } = await project();
    expect((await run(["status"])).out).toMatch(/journal {4}seq 0, 0 events, 0 kB, read in \d+ ms, 0 boards/);
  });

  test("status names the ids an older journal gave on several boards", async () => {
    const { cwd } = await project();
    const line = (seq: number, event: object) =>
      `${JSON.stringify({ seq, ts: "2026-11-18T08:00:00.000Z", actor: "agent", ...event })}\n`;
    const task = { event: "ElementAdded", id: "T1", type: "task", label: "Un", col: 1, lane: "todo" };
    writeFileSync(
      join(dataDir(cwd), "boards.jsonl"),
      line(1, { event: "BoardCreated", board: "a", title: "A", format: "kanban" }) +
        line(2, { event: "BoardCreated", board: "b", title: "B", format: "kanban" }) +
        line(3, { ...task, board: "a" }) +
        line(4, { ...task, board: "b" }),
    );
    expect((await sideco(["status"], { cwd })).out).toContain("ids        1 on several boards: T1 (a, b)");
    expect(await sideco(["renumber", "T1", "T7", "--board", "b"], { cwd })).toEqual({
      code: 0,
      out: "T7",
      err: "",
    });
    expect((await sideco(["status"], { cwd })).out).not.toContain("on several boards");
    expect((await sideco(["show", "T7", "--board", "b"], { cwd })).out).toContain(
      '  T7 (formerly T1) task "Un"',
    );
    expect((await sideco(["find", "T1"], { cwd })).out).toBe('a T1 task "Un"\nb T7 task "Un"');
    const taken = await sideco(["renumber", "T7", "T1", "--board", "b"], { cwd });
    expect(taken.err).toBe('sideco: T1 was already used on "a"; ids are never reused (next: T8)');
  });
});

describe("the agent models from the terminal", () => {
  test("the first write starts the companion and prints where to look", async () => {
    // A home of its own: the companion the other tests share may already run, and this one must start.
    const cwd = bareFolder();
    const env = apartHome(cwd);
    const run = (args: string[]) => sideco(args, { cwd, env });
    try {
      await run(["init"]);
      expect((await run(["status"])).out).toContain("server     not running");
      const result = await run(["board", "new", "Passage de commande", "--format", "event-storming"]);
      expect(result.err).toBe("");
      expect(result.out).toMatch(
        // The link `sideco url` and the MCP tool give, which brings the page already open.
        /^passage-de-commande \(http:\/\/127\.0\.0\.1:\d+\/w\/[\w.-]+\/go\/passage-de-commande\)$/,
      );
      const { url } = JSON.parse(
        readFileSync(join(dataDir(cwd, env.SIDECO_HOME), "server.json"), "utf8"),
      ) as {
        url: string;
      };
      const health = (await (await fetch(`${url}/health`)).json()) as { name: string; workspace: string };
      expect(health).toMatchObject({ name: "sideco", workspace: cwd });
    } finally {
      await run(["stop"]);
    }
  });

  test("the page is one self-contained document", async () => {
    const response = await fetch((await project(COMMANDE)).url());
    const page = await response.text();
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(page).toContain('<div id="app">');
    expect(page).not.toMatch(/<script[^>]+src=|<link[^>]+stylesheet/);
  });

  test("single commands print the id they minted", async () => {
    const { run } = await project('board new "Passage de commande" --format event-storming');
    expect((await run(["add", "actor", "Client", "--col", "1"])).out).toBe("P1");
    expect((await run(["add", "command", "Passer commande", "--col", "1"])).out).toBe("C1");
  });

  test("a batch on stdin is applied whole and reports its ids", async () => {
    const { run } = await project(
      'board new "Passage de commande" --format event-storming\nadd actor "Client" --col 1\nadd command "Passer commande" --col 1',
    );
    const result = await run(["apply"], {
      stdin:
        'add event "Commande passée" --col 1\nadd policy "Réserver le stock" --col 2\nlink C1 E1\nlink E1 R1\n',
    });
    expect(result).toEqual({ code: 0, out: "applied 4 commands (seq 8): E1 R1", err: "" });
  });

  test("show --lane reads a lane of a story map, its activities with it (T433)", async () => {
    const { run } = await project(LANED_MAP);
    const shown = await run(["show", "parcours", "--lane", "lane-1"]);
    expect(shown.code).toBe(0);
    expect(shown.out.split("\n")[0]).toEndWith("· part: lane lane-1");
    expect(shown.out).toContain("Par carte");
    expect(shown.out).toContain("Payer");
    expect(shown.out).not.toContain("Filtrer");
    expect((await run(["show", "parcours", "--col", "1"])).out).toContain("Filtrer");
  });

  test("a batch with one bad line changes nothing and names the line", async () => {
    const { run } = await project(COMMANDE);
    const result = await run(["apply"], { stdin: 'add event "Payée" --col 3\nlink E2 Z9\n' });
    expect(result.code).toBe(1);
    expect(result.err).toStartWith("sideco: command 2: ");
    expect((await run(["show"])).out).not.toContain("Payée");
  });

  test("a batch names the cards it adds and links them in the same round trip", async () => {
    const { run, data } = await project(COMMANDE);
    const result = await run(["apply"], {
      stdin: `board new "Checkout" --id checkout
add event "Order placed" --col 1 --alias placed
add policy "Reserve stock" --col 2 --alias reserve
link @placed @reserve
detail @placed "Emitted by the checkout"
note "Is the stock checked first?" --on @reserve
add command "Pay" --col 3 --from @placed
`,
    });
    // An id is given once in the project: E1, R1 and C1 are on the board before.
    expect(result).toEqual({ code: 0, out: "applied 7 commands (seq 16): E2 R2 N1 C2", err: "" });
    const shown = (await run(["show", "checkout"])).out;
    for (const piece of ["E2 -> R2", "E2 -> C2", "Emitted by the checkout", "N1 by agent on R2"])
      expect(shown).toContain(piece);
    expect(readFileSync(join(data, "boards.jsonl"), "utf8")).not.toContain("@placed");
  });

  test("a batch that refers to a name it never gave changes nothing and names the line", async () => {
    const { run } = await project('board new "Checkout" --id checkout\nadd event "Order placed" --col 1');
    const before = (await run(["show", "checkout"])).out;
    const result = await run(["apply", "--board", "checkout"], {
      stdin: 'add event "Shipped" --col 4 --alias shipped\nlink @shipped @nowhere\n',
    });
    expect(result).toEqual({
      code: 1,
      out: "",
      err: "sideco: command 2: nothing is named @nowhere earlier in this batch (names so far: shipped)",
    });
    expect(before).toContain("Order placed");
    expect((await run(["show", "checkout"])).out).toBe(before);
  });

  test("formats lists the workshops, and what each lane of impact / effort stands for", async () => {
    const listed = (await sideco(["formats"], { cwd: bareFolder() })).out;
    expect(listed).toContain("impact-effort — Impact / Effort: ");
    expect(listed).toContain("place with --lane quick|bet|fill|avoid");
    expect(listed).toContain("    quick      Quick wins: High impact · low effort");
    expect(listed).toContain("    avoid      Avoid: Low impact · high effort");
    // A lane whose name says it all is not spelled out.
    expect(listed).not.toContain("    todo ");
  });

  test("show prints the board as the agent reads it", async () => {
    const shown = (await (await project(COMMANDE)).run(["show"])).out;
    expect(shown).toContain("Passage de commande");
    for (const piece of ["P1", "C1", "E1", "R1", "C1 -> E1", "E1 -> R1"]) expect(shown).toContain(piece);
  });

  test("find prints the cards holding every word; with none, it says how to ask", async () => {
    const { run } = await project(COMMANDE);
    expect((await run(["find", "stock", "reserver"])).out).toBe(
      'passage-de-commande R1 policy "Réserver le stock"',
    );
    const bare = await run(["find"]);
    expect(bare.code).toBe(1);
    expect(bare.err).toContain("sideco find WORDS");
  });

  test("a mistake is explained on stderr with exit code 1", async () => {
    const result = await (await project(COMMANDE)).run(["add", "wizard", "Merlin"]);
    expect(result.code).toBe(1);
    expect(result.err).toStartWith("sideco: ");
    expect(result.out).toBe("");
  });
});

describe("the human answers on the board", () => {
  test("their edits come back as a digest, once", async () => {
    const { run, human } = await project(COMMANDE);
    const posted = await human(
      { kind: "rename", board: "passage-de-commande", id: "E1", label: "Commande validée" },
      {
        kind: "add",
        board: "passage-de-commande",
        type: "hotspot",
        label: "Et si le stock manque ?",
        col: 2,
      },
    );
    expect(posted.status).toBe(200);

    const changes = (await run(["changes"])).out;
    expect(changes).toContain("~ E1");
    expect(changes).toContain("Commande validée");
    expect(changes).toContain("+ H1");
    expect((await run(["changes"])).out).toBe("no change from the human since you last asked");
  });

  test("wait blocks until the human hands the turn over, then prints what they did", async () => {
    const { run, human, listened } = await project(COMMANDE);
    const waiting = run(["wait", "--timeout", "20"]);
    await listened();

    await human(
      { kind: "move", board: "passage-de-commande", id: "R1", col: 1 },
      { kind: "pass", board: "passage-de-commande", to: "agent", message: "à toi" },
    );
    const result = await waiting;
    expect(result.code).toBe(0);
    expect(result.out).toContain("R1");
    expect(result.out).toContain("à toi");
  });

  test("wait gives up politely at its timeout", async () => {
    const result = await (await project(COMMANDE)).run(["wait", "--timeout", "0.3"]);
    expect(result.code).toBe(0);
    expect(result.out).toContain("no hand-over yet");
  });
});

describe("Claude Code hooks, through stdin as Claude Code calls them", () => {
  test("SessionStart links the session, tells Claude where the board is and exports the session id", async () => {
    const { cwd, hook, url, session } = await project(COMMANDE);
    const envFile = join(cwd, "claude-env");
    const result = await hook(
      { hook_event_name: "SessionStart", source: "startup" },
      { CLAUDE_ENV_FILE: envFile },
    );
    expect(result.code).toBe(0);
    expect(result.out).toContain(url());
    expect(result.out).toContain("passage-de-commande (event-storming)");
    expect(readFileSync(envFile, "utf8")).toStartWith(`export SIDECO_SESSION='${session}'\nexport PATH='`);
  });

  test("UserPromptSubmit hands Claude the human's edits as additional context", async () => {
    const { hook, human } = await project(COMMANDE);
    await hook({ hook_event_name: "SessionStart", source: "startup" });
    await human({ kind: "note", board: "passage-de-commande", text: "Qui réserve ?", target: "R1" });
    const result = await hook({ hook_event_name: "UserPromptSubmit", prompt: "Continue le modèle" });
    expect(result.code).toBe(0);
    const output = JSON.parse(result.out) as {
      hookSpecificOutput: { hookEventName: string; additionalContext: string };
    };
    expect(output.hookSpecificOutput.hookEventName).toBe("UserPromptSubmit");
    expect(output.hookSpecificOutput.additionalContext).toContain("Qui réserve ?");
  });

  test("Claude answers a note in its thread, and reads the thread back", async () => {
    // N1 goes to a note on another board: a note's id, too, is given once in the project.
    const { run, human } = await project(`${COMMANDE}board new "Ailleurs" --id ailleurs\nnote "Ailleurs"\n`);
    await human({ kind: "note", board: "passage-de-commande", text: "Qui réserve ?", target: "R1" });
    const replied = await run(["reply", "N2", "L'entrepôt", "--board", "passage-de-commande"]);
    expect(replied.code).toBe(0);
    expect(replied.out.trim()).toBe("N3");
    const shown = await run(["show", "passage-de-commande"]);
    expect(shown.out).toContain("  N2 by human on R1: Qui réserve ?\n    N3 by agent: L'entrepôt");
    const refused = await run(["reply", "N9", "x", "--board", "passage-de-commande"]);
    expect(refused.code).not.toBe(0);
    expect(refused.err).toContain("no note N9");
  });

  test("a session names itself, and `sessions` lists it with what it follows", async () => {
    const { run: sideco, session, hook } = await project(COMMANDE);
    // Another session started first: `status` has to tell which is the one named.
    await hook({ session_id: `${session}-2`, hook_event_name: "SessionStart" });
    const env = { SIDECO_SESSION: session };
    // With several boards, naming the session needs none of them.
    await sideco(["board", "new", "Second tableau", "--format", "kanban", "--id", "second"], { env });
    const named = await sideco(["session", "name", "atelier"], { env });
    expect(named.err).toBe("");
    expect(named.code).toBe(0);
    // Gone, the board leaves the session: it follows only the one it is given next.
    await sideco(["board", "rm", "second"], { env });
    await sideco(["follow", "passage-de-commande"], { env });
    const listed = (await sideco(["sessions"], { env })).out;
    expect(listed).toContain(`atelier (${session})`);
    expect(listed).toContain("follows passage-de-commande  ← you");
    expect((await sideco(["status"])).out).toContain("session    atelier is");
  });

  test("the colour of a label's key is chosen from the terminal, with no board to name (S328)", async () => {
    const { run: sideco } = await project(COMMANDE);
    // With several boards, the colour of a key needs none of them: it is the project's.
    await sideco(["board", "new", "Second tableau", "--format", "kanban", "--id", "second"]);
    const coloured = await sideco(["colour", "type", "teal"]);
    expect(coloured.err).toBe("");
    expect(coloured.code).toBe(0);
    // On a board of its own: writing on the other would make this shell the one its hand-overs are for.
    const task = (
      await sideco(["add", "task", "Corriger", "--lane", "todo", "--board", "second"])
    ).out.trim();
    await sideco(["label", task, "type:bug", "--board", "second"]);
    expect((await sideco(["labels"])).out.trim().split("\n").at(-1)).toBe("colours  type teal");
    expect((await sideco(["export", "second", "--format", "svg"])).out).toContain('fill="#D6F2F0"');
    const refused = await sideco(["colour", "type", "red"]);
    expect(refused.code).not.toBe(0);
    expect(refused.err).toContain("must be one of: blue, green");
    await sideco(["colour", "type", "auto"]);
    expect((await sideco(["labels"])).out).not.toContain("colours");
  });

  test("cards are copied to another board under new ids, and the terminal is told which (T398)", async () => {
    const { run: sideco } = await project();
    await sideco(["board", "new", "Copie", "--format", "kanban", "--id", "copie"]);
    await sideco(["board", "new", "Source", "--format", "kanban", "--id", "source"]);
    const add = async (label: string) =>
      (await sideco(["add", "task", label, "--lane", "todo", "--board", "source"])).out.trim();
    const [one, two, three] = [await add("Un"), await add("Deux"), await add("Trois")];
    await sideco(["link", one, two, "--board", "source"]);
    await sideco(["link", two, three, "--board", "source"]);
    const copied = await sideco(["copy", one, two, "--to-board", "copie", "--board", "source"]);
    expect(copied.err).toBe("");
    expect(copied.out).toMatch(
      new RegExp(`^copied ${one} → T\\d+, ${two} → T\\d+\n1 link to a card not copied was left$`),
    );
    expect((await sideco(["show", "source", "--brief"])).out).toContain(three);
  });

  test("show gives a board's details by their first line, --details whole, a card's closed threads by id (T577)", async () => {
    const { run: sideco } = await project();
    await sideco(["board", "new", "Sobre", "--format", "kanban", "--id", "sobre"]);
    const card = (
      await sideco(["add", "task", "Un", "--lane", "todo", "--detail", "Résumé\nSuite"])
    ).out.trim();
    const shown = (await sideco(["show", "sobre"])).out;
    expect(shown).toContain(`${card} task "Un" — Résumé`);
    expect(shown).not.toContain("Suite");
    expect((await sideco(["show", "sobre", "--details"])).out).toContain("Suite");
    expect((await sideco(["show", "sobre", "--brief"])).out).not.toContain("Résumé");
    const note = (await sideco(["note", "Fermée ?", "--on", card])).out.match(/N\d+/)?.[0] ?? "";
    await sideco(["resolve", note]);
    expect((await sideco(["show", card])).out).toContain(`resolved: ${note} (--resolved to read them)`);
    expect((await sideco(["show", card, "--resolved"])).out).toContain("Fermée ? (resolved)");
  });

  test("move takes several ids to a column or a step, in one gesture one undo takes back (T638)", async () => {
    const { run: sideco } = await project();
    await sideco(["board", "new", "Tri", "--format", "kanban", "--id", "tri"]);
    const add = async (label: string) =>
      (await sideco(["add", "task", label, "--lane", "todo", "--board", "tri"])).out.trim();
    const [one, two, three] = [await add("Un"), await add("Deux"), await add("Trois")];
    const moved = await sideco(["move", one, two, "--lane", "done", "--board", "tri"]);
    expect(moved.err).toBe("");
    const done = (await sideco(["show", "tri", "--lane", "done", "--brief"])).out;
    expect(done).toContain(one);
    expect(done).toContain(two);
    expect(done).not.toContain(three);
    // One gesture, named by its cards.
    expect((await sideco(["undo", "--dry-run", "--board", "tri"])).out).toContain(
      `move ${one} ${two} --lane done`,
    );
    expect((await sideco(["undo", "--board", "tri"])).err).toBe("");
    expect((await sideco(["show", "tri", "--lane", "done", "--brief"])).out).not.toContain(one);

    await sideco(["board", "new", "Flux", "--format", "event-storming", "--id", "flux"]);
    const event = async (label: string) =>
      (await sideco(["add", "event", label, "--col", "1", "--board", "flux"])).out.trim();
    const [a, b] = [await event("A passé"), await event("B passé")];
    expect((await sideco(["move", a, b, "--col", "2", "--board", "flux"])).err).toBe("");
    const step = (await sideco(["show", "flux", "--col", "2", "--brief"])).out;
    expect(step).toContain(a);
    expect(step).toContain(b);

    // A batch line says the same, and --before places them before that card.
    expect((await sideco(["apply"], { stdin: `move ${one} ${two} --lane doing --board tri` })).err).toBe("");
    expect(
      (await sideco(["move", three, two, "--lane", "doing", "--before", one, "--board", "tri"])).err,
    ).toBe("");
    const doing = (await sideco(["show", "tri", "--lane", "doing", "--brief"])).out;
    expect(doing.indexOf(three)).toBeLessThan(doing.indexOf(one));
    expect(doing.indexOf(two)).toBeLessThan(doing.indexOf(one));
    const self = await sideco(["move", one, two, "--before", two, "--board", "tri"]);
    expect(self.err).toContain("is one of the cards moved");
  });

  test("undo takes back the session's own gesture; with two sessions and none said, it asks which (T610)", async () => {
    const { run: sideco } = await project();
    await sideco(["board", "new", "Deux", "--format", "kanban", "--id", "deux", "--session", "ui"]);
    const one = (
      await sideco(["add", "task", "Un", "--lane", "todo", "--board", "deux", "--session", "ui"])
    ).out.trim();
    await sideco(["rename", one, "Un, par ui", "--board", "deux", "--session", "ui"]);
    await sideco(["add", "task", "Deux", "--lane", "todo", "--board", "deux", "--session", "hq"]);
    const guessed = await sideco(["undo", "--board", "deux"]);
    expect(guessed.code).not.toBe(0);
    expect(guessed.err).toContain("--session");
    const undone = await sideco(["undo", "--board", "deux", "--session", "ui"]);
    expect(undone.out).toContain(`rename ${one}`);
    expect((await sideco(["show", "deux", "--brief"])).out).toContain(`${one} task "Un"`);
  });

  test("move --to-new-board makes a board of the same workshop for the cards; one undo takes it all back (T366)", async () => {
    const { run: sideco } = await project();
    await sideco(["board", "new", "Source", "--format", "kanban", "--id", "source"]);
    const add = async (label: string) =>
      (await sideco(["add", "task", label, "--lane", "doing", "--board", "source"])).out.trim();
    const [one, two, three] = [await add("Un"), await add("Deux"), await add("Trois")];
    const moved = await sideco(["move", one, two, "--to-new-board", "Sous sujet", "--board", "source"]);
    expect(moved.err).toBe("");
    expect(moved.out.trim()).toBe(`moved ${one}, ${two} to the new board sous-sujet (kanban)`);
    const made = (await sideco(["show", "sous-sujet", "--lane", "doing", "--brief"])).out;
    expect(made).toContain(`${one} task "Un"`);
    expect(made).toContain(`${two} task "Deux"`);
    expect((await sideco(["show", "source", "--brief"])).out).not.toContain(one);
    expect((await sideco(["undo", "--board", "source"])).err).toBe("");
    expect((await sideco(["boards"])).out).not.toContain("sous-sujet");
    expect((await sideco(["show", "source", "--brief"])).out).toContain(`${one} task "Un"`);
    expect((await sideco(["show", "source", "--brief"])).out).toContain(three);
  });

  test("a sequence board: participants of C4's kinds, a message M and a return RT drawn as arrows (T582)", async () => {
    const { run: sideco } = await project();
    const made = await sideco(["apply"], {
      stdin: [
        'board new "Connexion" --format sequence --id connexion',
        'add person "Navigateur" --alias nav',
        'add container "API" --alias api',
        'add message "login" --alias login',
        "link @nav @login",
        "link @login @api",
        'add return "jeton" --alias jeton',
        "link @api @jeton",
        "link @jeton @nav",
      ].join("\n"),
    });
    expect(made.err).toBe("");
    expect(made.out).toMatch(/: P\d+ CT\d+ M\d+ RT\d+$/m);
    const svg = (await sideco(["export", "connexion", "--format", "svg"])).out;
    expect(svg).toContain(">login<");
    expect(svg).toContain(">jeton<");
    // The return's arrow is dashed, the message's not: each is a card of its own (T585), the lifelines aside.
    const arrowOf = (name: string) => svg.split("<g transform=").find((g) => g.includes(`>${name}<`));
    expect(arrowOf("jeton")).toContain('stroke-dasharray="6 4"');
    expect(arrowOf("login")).not.toContain("stroke-dasharray");
    const [person, container] = made.out.trim().split(": ").at(-1)?.split(" ") ?? [];
    // A participant moved before another takes its column (T598).
    const moved = await sideco(["move", container ?? "", "--before", person ?? "", "--board", "connexion"]);
    expect(moved.err).toBe("");
    const shown = (await sideco(["show", "connexion"])).out;
    expect(shown.indexOf(` ${container} `)).toBeLessThan(shown.indexOf(` ${person} `));
    expect((await sideco(["formats"])).out).toContain('a message: link SENDER RECEIVER "name"');
  });

  test("a batch makes a card and the board that details it by board new --on @alias (T608)", async () => {
    const { run: sideco } = await project();
    const batch = await sideco(["apply"], {
      stdin: [
        'board new "Contexte" --format c4-context --id ctx',
        'add system "Sideco" --alias sideco',
        'board new "Détail" --format kanban --id detail --on @sideco',
        'board new "Encore" --format kanban --id encore',
        "origin @sideco --board encore",
      ].join("\n"),
    });
    expect(batch.err).toContain('opens "detail" already');
    const made = await sideco(["apply"], {
      stdin: [
        'board new "Contexte" --format c4-context --id ctx',
        'add system "Sideco" --alias sideco',
        'board new "Détail" --format kanban --id detail --on @sideco',
      ].join("\n"),
    });
    expect(made.err).toBe("");
    expect((await sideco(["show", "detail"])).out).toMatch(/details: Y\d+\n/);
  });

  test("a batch makes a context and its container diagram by board new --from; one undo takes the copy back (T607)", async () => {
    const { run: sideco } = await project();
    const batch = await sideco(["apply"], {
      stdin: [
        'board new "Contexte" --format c4-context --id ctx',
        'add person "Dev" --alias dev',
        'add system "Sideco" --alias sideco',
        'link @dev @sideco "utilise"',
        'board new "Conteneurs" --from ctx',
        'add container "API" --alias api',
      ].join("\n"),
    });
    expect(batch.err).toBe("");
    const shown = (await sideco(["show", "conteneurs"])).out;
    expect(shown).toContain("(c4-container");
    expect(shown).toMatch(/person "Dev"/);
    expect(shown).toMatch(/system "Sideco"/);
    expect(shown).toMatch(/details: Y\d+\n/);
    // The lines after it write on the board it made.
    expect(shown).toMatch(/container "API"/);
    // The container added, then the whole copy, each by one undo; the board stays, as `board new` alone.
    expect((await sideco(["undo", "--board", "conteneurs"])).out).toContain("add container");
    expect((await sideco(["undo", "--board", "conteneurs"])).err).toBe("");
    expect((await sideco(["boards"])).out).toMatch(/conteneurs {2}c4-container {2}0 cards/);
    expect((await sideco(["show", "ctx", "--brief"])).out).toMatch(/system "Sideco"/);

    // A context of two systems: the batch names the one it details by its alias.
    const two = await sideco(["apply"], {
      stdin: [
        'board new "Deux" --format c4-context --id deux',
        'add system "Banque" --alias banque',
        'add system "Boutique" --alias boutique',
        'board new "Boutique en détail" --id boutique --from deux --system @boutique',
      ].join("\n"),
    });
    expect(two.err).toBe("");
    const boutique = (await sideco(["show", "boutique"])).out;
    const detailed = /details: (Y\d+)/.exec(boutique)?.[1] ?? "";
    expect((await sideco(["show", detailed])).out).toContain('system "Boutique"');
  });

  test("board new --from makes the container diagram of a context: every card copied, the board detailing the system (S8, S13)", async () => {
    const { run: sideco } = await project();
    const context = await sideco(["apply"], {
      stdin: [
        'board new "Contexte" --format c4-context --id ctx',
        'add person "Dev" --alias dev',
        'add system "Sideco" --detail "Le compagnon." --alias sideco',
        'add external "GitHub" --alias gh',
        'link @dev @sideco "utilise"',
        'link @sideco @gh "publie"',
      ].join("\n"),
    });
    expect(context.err).toBe("");
    const made = await sideco(["board", "new", "Conteneurs", "--from", "ctx"]);
    expect(made.err).toBe("");
    expect(made.out.trim()).toMatch(
      /^made conteneurs \(c4-container\) from ctx, Y\d+ the system detailed: P\d+ → P\d+, Y\d+ → Y\d+, X\d+ → X\d+$/,
    );
    const shown = (await sideco(["show", "conteneurs"])).out;
    expect(shown).toMatch(/person "Dev"/);
    const system = /from ctx, (Y\d+) the system/.exec(made.out)?.[1] ?? "";
    expect(shown).toContain(`details: ${system}\n`);
    expect(shown).toMatch(/system "Sideco" — Le compagnon\.\n/);
    expect((await sideco(["show", system])).out).toContain('opens conteneurs "Conteneurs"');
    expect((await sideco(["board", "new", "Encore", "--from", "ctx"])).err).toContain(
      `${system} opens "conteneurs" already`,
    );
    expect(shown).toMatch(/-> Y\d+ "utilise"/);
    expect(shown).toMatch(/Y\d+ -> X\d+ "publie"/);
    // Each copy is on the new board, and no id of level 1 is.
    const copies = [...made.out.matchAll(/→ ([A-Z]+\d+)/g)].map((m) => m[1] ?? "");
    const brief = (await sideco(["show", "conteneurs", "--brief"])).out;
    const ctxBrief = (await sideco(["show", "ctx", "--brief"])).out;
    for (const id of copies) {
      expect(brief).toContain(`${id} `);
      expect(ctxBrief).not.toContain(`${id} `);
    }
    const refused = await sideco(["board", "new", "Autre", "--from", "ctx", "--format", "kanban"]);
    expect(refused.err).toContain("--from makes a c4-container");
    const banque = (await sideco(["add", "system", "Banque", "--board", "ctx"])).out.trim();
    expect((await sideco(["board", "new", "Trois", "--from", "ctx"])).err).toContain("several systems");
    const chosen = await sideco([
      "board",
      "new",
      "Trois",
      "--from",
      "ctx",
      "--system",
      banque,
      "--id",
      "trois",
    ]);
    expect(chosen.out).toContain(`made trois (c4-container) from ctx, ${banque} the system detailed`);
    // In a batch too, a context of several systems says which there are (T607).
    const batch = await sideco(["apply"], { stdin: 'board new "Quatre" --from ctx' });
    expect(batch.err).toContain("several systems");
  });

  test("a board says the card it details, set by board new --on or origin, cleared by origin --clear (S13)", async () => {
    const { run: sideco } = await project();
    const made = await sideco(["apply"], {
      stdin: ['board new "Carte" --format kanban --id cartes', 'add story "Paiement" --lane todo'].join("\n"),
    });
    const story = made.out.trim().split(" ").at(-1) ?? "";
    expect(
      (await sideco(["board", "new", "Détail", "--format", "flow", "--id", "detail", "--on", story])).err,
    ).toBe("");
    expect((await sideco(["show", "detail"])).out).toContain(`details: ${story}`);
    expect((await sideco(["boards"])).out).toMatch(new RegExp(`detail .*"Détail"  details ${story}`));
    expect((await sideco(["board", "new", "Autre", "--format", "flow", "--on", story])).err).toContain(
      `${story} opens "detail" already`,
    );
    expect((await sideco(["origin", "--clear", "--board", "detail"])).err).toBe("");
    expect((await sideco(["show", "detail"])).out).not.toContain("details:");
    expect((await sideco(["origin", story, "--board", "detail"])).err).toBe("");
    expect((await sideco(["show", story])).out).toContain('opens detail "Détail"');
    expect((await sideco(["origin", story, "--board", "cartes"])).err).toContain("its own card");
  });

  test("a label is renamed on every card of every board, and one undo a board takes it back (S328)", async () => {
    const { run: sideco } = await project();
    // One batch, one process: each step of this file is a real process (T475).
    const made = await sideco(["apply"], {
      stdin: [
        'board new "Troisième" --format kanban --id troisieme',
        'add task "Un" --lane todo --alias un',
        'add task "Deux" --lane todo --alias deux',
        "label @un type:bug",
        "label @deux type:bug ui",
      ].join("\n"),
    });
    expect(made.code).toBe(0);
    const renamed = await sideco(["relabel", "type:bug", "type:issue"]);
    expect(renamed.err).toBe("");
    expect(renamed.out.trim()).toBe("type:bug is now type:issue on 2 cards of 1 board");
    const labels = async () => (await sideco(["labels", "type"])).out;
    const after = await labels();
    expect(after).toContain("type:issue");
    expect(after).not.toContain("type:bug");
    // One gesture a board: a single undo brings the old name back on both cards.
    await sideco(["undo", "--board", "troisieme"]);
    const back = await labels();
    expect(back).toContain("type:bug");
    expect(back).not.toContain("type:issue");
    expect((await sideco(["relabel", "type:none", "type:issue"])).out.trim()).toBe("no card wears type:none");
    expect((await sideco(["relabel", "ui", "ui"])).out.trim()).toBe("ui is its name already");
    expect((await sideco(["relabel", "", "x"])).code).not.toBe(0);
    const short = await sideco(["relabel", "type:bug"]);
    expect(short.code).not.toBe(0);
    expect(short.err).toContain("sideco relabel OLD NEW");
  });

  test("tool calls and the end of the turn land in the session, visible in status", async () => {
    const { run: sideco, hook, data, session } = await project(COMMANDE);
    await hook({ hook_event_name: "SessionStart", source: "startup" });
    await hook({
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
      tool_use_id: "t1",
      tool_input: { command: "bun test" },
    });
    expect((await sideco(["status"])).out).toContain(`session    ${session} is running`);
    await hook({
      hook_event_name: "PostToolUse",
      tool_name: "Bash",
      tool_use_id: "t1",
      tool_response: "secret output",
    });
    await hook({ hook_event_name: "Stop", last_assistant_message: "Voilà." });
    expect((await sideco(["status"])).out).toContain(`session    ${session} is idle`);
    expect(readFileSync(join(data, "sessions.jsonl"), "utf8")).not.toContain("secret output");
  });

  test("the Stop hook with --rewake wakes Claude (exit 2) when the human, page open, hands over", async () => {
    const { hook, human, url, listened } = await project(COMMANDE);
    await hook({ hook_event_name: "SessionStart", source: "startup" });
    const page = new AbortController();
    const stream = await fetch(`${url()}/api/events`, { signal: page.signal });
    const parked = hook({ hook_event_name: "Stop" }, {}, true);
    await listened();
    await human(
      { kind: "rename", board: "passage-de-commande", id: "R1", label: "Réserver le stock sous 5 min" },
      { kind: "pass", board: "passage-de-commande", to: "agent" },
    );
    const result = await parked;
    expect(result.code).toBe(2);
    expect(result.out).toBe("");
    expect(result.err).toContain("Réserver le stock sous 5 min");
    page.abort();
    await stream.body?.cancel().catch(() => {});
  });

  test("the --rewake hook returns at once in an unattended session", async () => {
    const { hook, url } = await project(COMMANDE);
    await hook({ hook_event_name: "SessionStart", source: "startup" });
    const started = performance.now();
    const page = new AbortController();
    const stream = await fetch(`${url()}/api/events`, { signal: page.signal });
    const headless = { CLAUDE_CODE_SESSION_ATTENDED: "0", CLAUDE_CODE_ENTRYPOINT: "sdk-cli" };
    expect(await hook({ hook_event_name: "Stop" }, headless, true)).toEqual({ code: 0, out: "", err: "" });
    expect(performance.now() - started).toBeLessThan(3000);
    page.abort();
    await stream.body?.cancel().catch(() => {});
  });

  test("the SessionEnd hook frees a parked hook, within the 1.5 s Claude Code gives a plugin", async () => {
    const { run: sideco, hook, url, listened, session } = await project(COMMANDE);
    await hook({ hook_event_name: "SessionStart", source: "startup" });
    const page = new AbortController();
    const stream = await fetch(`${url()}/api/events`, { signal: page.signal });
    const parked = hook({ hook_event_name: "Stop" }, {}, true);
    await listened();
    // The 1.5 s is Claude Code's, launcher included: a bare start, measured here just before, is what
    // a load adds to every process (T475); what is compared is what the hook takes past it.
    const quiet = performance.now();
    await sideco(["--version"]);
    const started = performance.now();
    const ended = await hook({ hook_event_name: "SessionEnd", reason: "prompt_input_exit" });
    const took = performance.now() - started;
    const bare = started - quiet;
    console.log(
      `SessionEnd hook, through the launcher: ${Math.round(took)} ms (a bare start: ${Math.round(bare)} ms)`,
    );
    expect(ended).toEqual({ code: 0, out: "", err: "" });
    expect(took).toBeLessThan(1500 + bare - QUIET_START_MS);
    expect(await parked).toEqual({ code: 0, out: "", err: "" });
    expect((await sideco(["status"])).out).toContain(`session    ${session} is ended`);
    page.abort();
    await stream.body?.cancel().catch(() => {});
  });

  test("garbage on stdin never breaks the session", async () => {
    const { run: sideco } = await project(COMMANDE);
    expect(await sideco(["hook"], { stdin: "not json" })).toEqual({ code: 0, out: "", err: "" });
    expect(await sideco(["hook"], { stdin: "[]" })).toEqual({ code: 0, out: "", err: "" });
  });
});

describe("sharing", () => {
  test("reset empties the demo alone, never a project's own boards (T498)", async () => {
    const { cwd, run } = await project('board new "Mine" --id mine');
    writeFileSync(join(cwd, "seed.sideco"), 'board new "Ideas" --id ideas --format kanban\n');
    expect((await run(["reset"])).err).toContain("reset needs the seed");
    const refused = await run(["reset", "seed.sideco"]);
    expect(refused.code).not.toBe(0);
    expect(refused.err).toContain("reset empties the demo alone: start it with sideco serve --demo HOST");
    expect((await run(["boards"])).out).toContain("mine");
  });

  test("serve --demo names the demo's host, a public one (T497)", async () => {
    const { cwd } = await project();
    const env = apartHome(cwd);
    const bare = await sideco(["serve", "--demo"], { cwd, env });
    expect(bare.code).not.toBe(0);
    expect(bare.err).toContain("serve --demo needs the demo's host");
    const local = await sideco(["serve"], { cwd, env: { ...env, SIDECO_DEMO_HOST: "localhost" } });
    expect(local.code).not.toBe(0);
    expect(local.err).toContain("localhost is not a public host");
  });

  test("export writes a design note, a diagram, an image, a model", async () => {
    const { run: sideco } = await project(COMMANDE);
    const md = (await sideco(["export", "--format", "md"])).out;
    expect(md).toStartWith("# Passage de commande");
    expect(md).toContain("```mermaid");
    expect((await sideco(["export", "--format", "mermaid"])).out).toContain("flowchart LR\n");
    expect((await sideco(["export", "--format", "svg"])).out).toStartWith("<svg");
    const model = JSON.parse((await sideco(["export", "--format", "json"])).out) as { title: string };
    expect(model.title).toBe("Passage de commande");
  });

  test("an export longer than a pipe holds is whole for a reader that is slow to read it (T302)", async () => {
    const { cwd } = await project();
    const word = "Une règle de gestion assez longue pour peser. ".repeat(8);
    const adds = Array.from({ length: 300 }, (_, i) => `add event "Fait ${i}" --col 1 --detail "${word}"`);
    const made = await sideco(["apply"], { cwd, stdin: `board new "Gros" --id gros\n${adds.join("\n")}\n` });
    expect(made.code).toBe(0);
    const whole = (await sideco(["export", "gros", "--format", "json"], { cwd })).out.length;
    expect(whole).toBeGreaterThan(70_000);
    // The reader waits before it reads: the pipe fills, and what is left must not be dropped as the command ends.
    const child = Bun.spawn(["/bin/sh", "-c", `"${SIDECO}" export gros --format json | (sleep 1; wc -c)`], {
      cwd,
      env: { ...process.env, SIDECO_PORT: "0", SIDECO_SESSION: "", SIDECO_BOARD: "", SIDECO_LANG: "" },
      stdout: "pipe",
      stderr: "pipe",
    });
    const read = Number((await new Response(child.stdout).text()).trim());
    await child.exited;
    expect(read).toBeGreaterThanOrEqual(whole);
  });

  test("exports are in English unless --lang or SIDECO_LANG says otherwise", async () => {
    const { run: sideco } = await project(COMMANDE);
    expect((await sideco(["export"])).out).toContain("## Cards\n");
    expect((await sideco(["export", "--lang", "fr"])).out).toContain("## Cartes\n");
    expect((await sideco(["export"], { env: { SIDECO_LANG: "fr_FR.UTF-8" } })).out).toContain("## Cartes\n");
    // The flag wins over the environment.
    expect((await sideco(["export", "--lang", "en"], { env: { SIDECO_LANG: "fr" } })).out).toContain(
      "## Cards\n",
    );
    const unknown = await sideco(["export", "--lang", "tlh"]);
    expect(unknown.code).toBe(1);
    expect(unknown.err).toBe("sideco: --lang is one of: en, fr");
  });

  test("a file that cannot be written is one plain line on stderr, not a stack trace", async () => {
    const { run: sideco, cwd } = await project(COMMANDE);
    const result = await sideco([
      "export",
      "--format",
      "md",
      "--out",
      join(cwd, "no", "such", "dir", "note.md"),
    ]);
    expect(result.code).toBe(1);
    expect(result.err.split("\n")).toHaveLength(1);
    expect(result.err).toMatch(/^sideco: ENOENT: no such file or directory/);
  });

  test("an exported model imports as a new board with the same elements and links", async () => {
    const { run: sideco, cwd } = await project(COMMANDE);
    const file = join(cwd, "copie.model.json");
    await sideco(["export", "--format", "json", "--out", file]);
    const result = await sideco(["import", file, "--id", "copie"]);
    expect(result.out).toStartWith("imported as board copie");
    // The model carries the design, not the conversation: open notes stay behind.
    // An id is given once in the project, so the copy's cards take new ones: compare without them.
    const body = (text: string): string =>
      (text.split("\n").slice(1).join("\n").split("\nopen notes")[0] ?? "").replace(/\b[A-Z]\d+\b/g, "#");
    expect(body((await sideco(["show", "copie"])).out)).toBe(
      body((await sideco(["show", "passage-de-commande"])).out),
    );
    expect((await sideco(["status"])).out).not.toContain("on several boards");
  });

  test("publish writes a static site that the companion serves", async () => {
    const { run: sideco, data, url: address } = await project(COMMANDE);
    const url = address();
    const result = await sideco(["publish"]);
    expect(result.out).toContain(`served at ${url}/pub/`);
    for (const file of [
      "index.html",
      "passage-de-commande.md",
      "passage-de-commande.html",
      "passage-de-commande.svg",
    ])
      expect(existsSync(join(data, "site", file))).toBe(true);
    const index = await (await fetch(`${url}/pub/`)).text();
    expect(index).toContain("Passage de commande");
    expect(index).toContain("<h1>Sideco boards</h1>");
    await sideco(["publish", "--lang", "fr"]);
    expect(await (await fetch(`${url}/pub/`)).text()).toContain("<h1>Tableaux Sideco</h1>");
    expect((await fetch(`${url}/pub/passage-de-commande.svg`)).headers.get("content-type")).toContain(
      "image/svg+xml",
    );
  });
});

describe("opening the page, by the agent as well as the human", () => {
  /** A stand-in browser: it writes the address it was asked to open into a file. */
  const visits = (dir: string): string => join(dir, "visits.txt");
  const recorder = (dir: string): Record<string, string> => {
    const script = join(dir, "browser.sh");
    writeFileSync(script, `#!/bin/sh\necho "$1" >> '${visits(dir)}'\n`, { mode: 0o755 });
    return { BROWSER: script };
  };
  const visited = (dir: string): string[] =>
    existsSync(visits(dir)) ? readFileSync(visits(dir), "utf8").trim().split("\n") : [];

  /** Another project, with its own companion, stopped and removed afterwards. */
  async function elsewhere(run: (dir: string) => Promise<void>): Promise<void> {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "sideco-cli-open-")));
    mkdirSync(join(dir, ".sideco")); // its notes where this process reads them, whatever home it has
    try {
      await run(dir);
    } finally {
      await sideco(["stop"], { cwd: dir, env: apartHome(dir) });
      rmSync(dir, { recursive: true, force: true });
    }
  }

  test("status says whether anyone is looking at the board", async () => {
    expect((await (await project(COMMANDE)).run(["status"])).out).toContain(
      "page       not open (open it with `sideco open`)",
    );
  });

  test("with agy on the machine, open suggests `sideco setup agy` on its error stream (T351)", async () => {
    const { run, url } = await project(COMMANDE);
    const opened = await run(["open"], { env: { SIDECO_AGY: "/usr/local/bin/agy" } });
    expect(opened.out).toContain(url());
    expect(opened.err).toBe("agy is installed: `sideco setup agy` lets it use this board too");
  });

  test("open shows the page once: with a page already open it only prints the address", async () => {
    const { run, cwd, url: address } = await project(COMMANDE);
    const url = address();
    const first = await run(["open"], { env: recorder(cwd) });
    expect(first).toEqual({ code: 0, out: `${url}\nopened in the browser`, err: "" });
    expect(visited(cwd)).toEqual([url]);

    const page = new AbortController();
    const stream = await fetch(`${url}/api/events`, { signal: page.signal });
    expect((await run(["status"])).out).toContain("page       open in 1 window");
    const second = await run(["open"], { env: recorder(cwd) });
    expect(second).toEqual({ code: 0, out: `${url}\nalready open in the browser`, err: "" });
    expect(visited(cwd)).toEqual([url]);
    page.abort();
    await stream.body?.cancel().catch(() => {});
  });

  /** The address the companion of `dir` left for its clients, once it answers there. */
  function addressOf(dir: string): Promise<string> {
    const note = join(dataDir(dir), "server.json");
    return until(async () => {
      if (!existsSync(note)) return undefined;
      const { url: address } = JSON.parse(readFileSync(note, "utf8")) as { url: string };
      const answers = await fetch(`${address}/health`)
        .then((r) => r.ok)
        .catch(() => false);
      return answers ? address : undefined;
    }, "the companion to start");
  }

  test("after a restart, open waits for the page left open to come back instead of opening another", () =>
    elsewhere(async (dir) => {
      await sideco(["open"], { cwd: dir, env: { ...recorder(dir), ...apartHome(dir) } });
      await sideco(["board", "new", "Atelier"], { cwd: dir, env: apartHome(dir) });
      await sideco(["stop"], { cwd: dir, env: apartHome(dir) });
      expect(visited(dir)).toHaveLength(1);

      // The companion is down; the tab is still there and will reconnect a moment after it is back.
      const opening = sideco(["open"], { cwd: dir, env: { ...recorder(dir), ...apartHome(dir) } });
      const address = await addressOf(dir);
      await Bun.sleep(600);
      const page = new AbortController();
      const stream = await fetch(`${address}/api/events`, { signal: page.signal });
      expect(await opening).toEqual({ code: 0, out: `${address}\nalready open in the browser`, err: "" });
      expect(visited(dir)).toHaveLength(1);
      page.abort();
      await stream.body?.cancel().catch(() => {});
    }));

  test("after a restart with no page left, open shows one once the wait is over", () =>
    elsewhere(async (dir) => {
      await sideco(["open"], { cwd: dir, env: { ...recorder(dir), ...apartHome(dir) } });
      await sideco(["board", "new", "Atelier"], { cwd: dir, env: apartHome(dir) });
      await sideco(["stop"], { cwd: dir, env: apartHome(dir) });
      const env = { ...recorder(dir), ...apartHome(dir), SIDECO_PAGE_RETURN_MS: "400" };
      const began = Date.now();
      const result = await sideco(["open"], { cwd: dir, env });
      expect(result.out).toEndWith("opened in the browser");
      expect(Date.now() - began).toBeGreaterThanOrEqual(400);
      expect(visited(dir)).toHaveLength(2);
    }));

  test("a shell that may not open a browser has the companion do it", () =>
    elsewhere(async (dir) => {
      // The companion starts where a browser opens, as the plugin's hook starts it outside the sandbox.
      const started = await sideco(["open"], { cwd: dir, env: { ...recorder(dir), ...apartHome(dir) } });
      const address = started.out.split("\n")[0] ?? "";
      expect(visited(dir)).toEqual([address]);
      // The next shell cannot open one, as a sandboxed shell cannot.
      const asked = await sideco(["open"], { cwd: dir, env: { BROWSER: "false", ...apartHome(dir) } });
      expect(asked).toEqual({ code: 0, out: `${address}\nopened in the browser`, err: "" });
      expect(visited(dir)).toEqual([address, address]);
    }));

  test("when neither the shell nor the companion can open a browser, open says so and fails", () =>
    elsewhere(async (dir) => {
      const result = await sideco(["open"], { cwd: dir, env: { BROWSER: "false", ...apartHome(dir) } });
      expect(result.code).toBe(1);
      expect(result.out).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/w\/[\w.-]+$/);
      expect(result.err).toBe(
        "sideco: could not open the browser, from this shell or from the companion (a sandbox blocks it, or no browser is set). Run `sideco open` outside the sandbox, or give the user the address above.",
      );
    }));
});

describe("the page's language", () => {
  test("the companion serves the page in English by default", async () => {
    expect(await (await fetch((await project(COMMANDE)).url())).text()).toStartWith(
      '<!doctype html>\n<html lang="en">',
    );
  });

  test("a companion started with SIDECO_LANG=fr serves it in French", async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "sideco-cli-lang-")));
    try {
      const started = await sideco(["open"], { cwd: dir, env: { SIDECO_LANG: "fr", ...apartHome(dir) } });
      const address = started.out.split("\n")[0] ?? "";
      expect(await (await fetch(address)).text()).toStartWith('<!doctype html>\n<html lang="fr">');
    } finally {
      await sideco(["stop"], { cwd: dir, env: apartHome(dir) });
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("reading a part of a board", () => {
  test("`sideco show` takes a column, the notes, or the cards without their details", async () => {
    const { run: sideco } = await project(COMMANDE);
    const column = await sideco(["show", "passage-de-commande", "--col", "1"]);
    expect(column.out.split("\n")[0]).toEndWith("· part: col 1");
    expect(column.out).not.toContain("col 2");
    const brief = await sideco(["show", "passage-de-commande", "--brief"]);
    expect(brief.out.split("\n")[0]).toEndWith("· part: brief");
    const notes = await sideco(["show", "passage-de-commande", "--notes", "--col", "1"]);
    expect(notes.out.split("\n")[0]).toEndWith("· part: col 1, notes");
  });

  test("`sideco show ID` shows one card; a part the board does not have is refused in words", async () => {
    const { run: sideco } = await project(COMMANDE);
    const card = await sideco(["show", "E1", "--board", "passage-de-commande"]);
    expect(card.out.split("\n")[0]).toEndWith("· part: card E1");
    expect(card.out).toContain("  in col ");
    const refused = await sideco(["show", "passage-de-commande", "--lane", "todo"]);
    expect(refused.code).toBe(1);
    expect(refused.err).toContain("have no columns");
  });
});

describe("the address of a board or a card in the page", () => {
  const BOARD = "passage-de-commande";

  test("`sideco url ID` is the card's, `sideco url BOARD` the board's, `sideco url` the companion's", async () => {
    const { run: sideco, url } = await project(COMMANDE);
    const origin = (await sideco(["url"])).out;
    expect(origin).toBe(url());
    expect((await sideco(["url", "E1", "--board", BOARD])).out).toBe(`${origin}/go/${BOARD}/E1`);
    expect((await sideco(["url", BOARD])).out).toBe(`${origin}/go/${BOARD}`);
  });

  test("`sideco url ID` finds the board of a card that only one board holds (T325)", async () => {
    const { run: sideco } = await project(COMMANDE);
    const origin = (await sideco(["url"])).out;
    await sideco(["board", "new", "Ailleurs", "--id", "ailleurs", "--format", "kanban"]);
    expect((await sideco(["url", "E1"])).out).toBe(`${origin}/go/${BOARD}/E1`);
    const nowhere = await sideco(["url", "E999"]);
    expect(nowhere.code).toBe(1);
    expect(nowhere.err).toContain("which board?");
  });

  test("an address is given only for what exists", async () => {
    const { run: sideco } = await project(COMMANDE);
    const card = await sideco(["url", "E999", "--board", BOARD]);
    expect(card.code).toBe(1);
    expect(card.err).toContain(`no E999 on ${BOARD}`);
    const board = await sideco(["url", "nulle-part"]);
    expect(board.code).toBe(1);
    expect(board.err).toContain('no board "nulle-part"');
  });

  test("`sideco show ID` gives the card's address under its first line", async () => {
    const { run, url } = await project(COMMANDE);
    const lines = (await run(["show", "E1", "--board", BOARD])).out.split("\n");
    expect(lines[0]).toEndWith("· part: card E1");
    expect(lines[1]).toBe(`  ${url()}/go/${BOARD}/E1`);
  });
});

describe("the status line of Claude Code", () => {
  test("`sideco statusline` reads the session on stdin and prints the companion's address, clickable", async () => {
    const { run, cwd, url } = await project(COMMANDE);
    const line = await run(["statusline"], { stdin: JSON.stringify({ workspace: { current_dir: cwd } }) });
    expect(line.code).toBe(0);
    expect(line.out).toBe(`\x1b]8;;${url()}\x07sideco · ${url().replace("http://", "")}\x1b]8;;\x07`);
  });

  test("outside a workspace it prints nothing and still succeeds", async () => {
    const line = await sideco(["statusline"], { stdin: JSON.stringify({ cwd: tmpdir() }), cwd: tmpdir() });
    expect(line).toEqual({ code: 0, out: "", err: "" });
  });

  test("`sideco statusline --install` sets it in Claude Code's settings, once, keeping the rest", async () => {
    const config = mkdtempSync(join(tmpdir(), "sideco-config-"));
    try {
      writeFileSync(join(config, "settings.json"), JSON.stringify({ model: "opus" }));
      const env = { CLAUDE_CONFIG_DIR: config };
      const first = await sideco(["statusline", "--install"], { env, cwd: config });
      expect(first.code).toBe(0);
      expect(first.out).toContain("status line set in");
      const settings = JSON.parse(readFileSync(join(config, "settings.json"), "utf8"));
      expect(settings.model).toBe("opus");
      expect(settings.statusLine).toEqual({ type: "command", command: `${SIDECO} statusline` });
      const again = await sideco(["statusline", "--install"], { env, cwd: config });
      expect(again.out).toContain("already shows Sideco");
    } finally {
      rmSync(config, { recursive: true, force: true });
    }
  });
});

describe("Bun, the one thing Sideco needs", () => {
  const bare = (home: string) =>
    Bun.spawn(["/bin/sh", SIDECO, "help"], {
      env: { PATH: "/usr/bin:/bin", HOME: home },
      stdout: "pipe",
      stderr: "pipe",
    });

  test("missing, the binary says what to install instead of `bun: not found`", async () => {
    const home = mkdtempSync(join(tmpdir(), "sideco-home-"));
    try {
      const child = bare(home);
      expect(await child.exited).toBe(1);
      expect(await new Response(child.stderr).text()).toContain("curl -fsSL https://bun.sh/install | bash");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("installed in ~/.bun but not in the PATH, as a hook's shell may have it, it is found", async () => {
    const home = mkdtempSync(join(tmpdir(), "sideco-home-"));
    try {
      mkdirSync(join(home, ".bun", "bin"), { recursive: true });
      symlinkSync(process.execPath, join(home, ".bun", "bin", "bun"));
      const child = bare(home);
      expect(await child.exited).toBe(0);
      expect(await new Response(child.stdout).text()).toContain("sideco statusline --install");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});

describe("Claude takes back its own gestures", () => {
  const B = ["--board", "annuler-cli"];
  /** A board of Claude's, with one event on it, E1. */
  const ANNULER = 'board new "Annuler" --id annuler-cli\nadd event "Commande passée" --col 1';

  test("`sideco undo --dry-run` names the gesture and writes nothing; undo and redo name what they did", async () => {
    const { run: sideco } = await project(ANNULER);
    await sideco(["add", "event", "Annulable", "--col", "3", ...B]);
    const preview = await sideco(["undo", "--dry-run", ...B]);
    expect(preview.out).toMatch(/^would undo seq \d+: add event "Annulable" \(E\d+\)$/);
    expect((await sideco(["show", ...B])).out).toContain("Annulable");
    const undone = await sideco(["undo", ...B]);
    expect(undone.out).toMatch(/^undid seq \d+: add event "Annulable" \(E\d+\)$/);
    expect((await sideco(["show", ...B])).out).not.toContain("Annulable");
    const redone = await sideco(["redo", ...B]);
    expect(redone.out).toMatch(/^redid seq \d+: add event "Annulable" \(E\d+\)$/);
    expect((await sideco(["show", ...B])).out).toContain("Annulable");
  });

  test("a gesture the human changed since is refused, in words, with exit code 1", async () => {
    const { run: sideco, human } = await project(ANNULER);
    const first = "E1"; // the event ANNULER adds
    // A gesture of Claude's the human leaves alone, under the one they change: the next undo takes it back.
    await sideco(["add", "event", "Annulable", "--col", "3", ...B]);
    await sideco(["rename", first, "Par Claude", ...B]);
    expect((await human({ kind: "rename", board: "annuler-cli", id: first, label: "Par toi" })).status).toBe(
      200,
    );
    const preview = await sideco(["undo", "--dry-run", ...B]);
    expect(preview.code).toBe(0);
    expect(preview.out).toMatch(
      new RegExp(`^would be refused: your gesture seq \\d+ \\(rename ${first} "Par Claude"\\)`),
    );
    const refused = await sideco(["undo", ...B]);
    expect(refused.code).toBe(1);
    expect(refused.err).toMatch(
      new RegExp(
        `^sideco: refused: your gesture seq \\d+ \\(rename ${first} "Par Claude"\\) was changed since by the human \\(seq \\d+: rename ${first} "Par toi"\\); the next undo takes back seq \\d+`,
      ),
    );
    expect((await sideco(["show", first, ...B])).out).toContain("Par toi");
  });
});

describe("two sessions in one project", () => {
  /** A project where its session and a second one have started, and what each is told at its next prompt. */
  async function twoSessions() {
    const p = await project(COMMANDE);
    const [s1, s2] = [p.session, `${p.session}-2`];
    for (const session of [s1, s2]) await p.hook({ session_id: session, hook_event_name: "SessionStart" });
    const told = async (session: string): Promise<string> =>
      (await p.hook({ session_id: session, hook_event_name: "UserPromptSubmit", prompt: "Continue" })).out;
    return { ...p, told, s1, s2 };
  }

  test("each is told what the human changes on the boards it follows, and only there", async () => {
    const { run: sideco, human, told, s1, s2 } = await twoSessions();
    const made = await sideco(["board", "new", "Autre chantier", "--id", "autre", "--session", s2]);
    expect(made.code).toBe(0);
    await human({ kind: "note", board: "autre", text: "Pour la seconde session" });
    expect(await told(s1)).not.toContain("Pour la seconde session");
    expect(await told(s2)).toContain("Pour la seconde session");
  });

  test("reading a board with `sideco show` takes it; `sideco unfollow` lets go of it", async () => {
    const { run: sideco, human, told, s2 } = await twoSessions();
    await sideco(["show", "passage-de-commande", "--session", s2]);
    await human({ kind: "note", board: "passage-de-commande", text: "Lue par les deux" });
    expect(await told(s2)).toContain("Lue par les deux");
    const left = await sideco(["unfollow", "passage-de-commande", "--session", s2]);
    expect(left.out.trim()).toBe("no longer following passage-de-commande");
    await human({ kind: "note", board: "passage-de-commande", text: "Plus pour la seconde" });
    expect(await told(s2)).not.toContain("Plus pour la seconde");
    expect((await sideco(["follow", "nulle-part", "--session", s2])).code).not.toBe(0);
  });
});

describe("tidying up", () => {
  test("a board that is not there is said in one line, never as a stack trace (T522)", async () => {
    const { run: sideco } = await project('board new "Suivi" --id suivi --format kanban');
    for (const args of [
      ["archive", "--board", "suivi", "--to", "absent"],
      ["archive", "--board", "absent", "--to", "suivi"],
    ]) {
      const said = await sideco(args);
      expect(said.code).toBe(1);
      expect(said.err).toStartWith('sideco: no board "absent" (boards: suivi)');
      expect(said.err.trim().split("\n")).toHaveLength(1);
    }
  });

  test("a board is removed by its id and leaves the list; the journal keeps its history", async () => {
    const { run: sideco, data } = await project(COMMANDE);
    await sideco(["board", "new", "Brouillon", "--format", "kanban"]);
    await sideco(["add", "task", "À jeter", "--lane", "todo", "--board", "brouillon"]);
    expect((await sideco(["boards"])).out).toContain("brouillon");

    expect(await sideco(["board", "rm", "brouillon"])).toEqual({
      code: 0,
      out: "removed board brouillon",
      err: "",
    });
    expect((await sideco(["boards"])).out).not.toContain("brouillon");
    expect(readFileSync(join(data, "boards.jsonl"), "utf8")).toContain('"label":"À jeter"');

    const again = await sideco(["board", "rm", "brouillon"]);
    expect(again.code).toBe(1);
    expect(again.err).toContain('no board "brouillon"');
  });

  test("`board rm` without an id removes nothing", async () => {
    const { run: sideco } = await project(COMMANDE);
    const result = await sideco(["board", "rm"]);
    expect(result.code).toBe(1);
    expect(result.err).toContain("`board rm` needs the id of the board");
    expect((await sideco(["boards"])).out).toContain("passage-de-commande");
  });
});

describe("history", () => {
  test("the journal outlives the companion: same board, and the sequence goes on", async () => {
    // A home of its own: stopping its companion leaves the one the other tests share.
    const cwd = bareFolder();
    const env = apartHome(cwd);
    const at = (args: string[], stdin?: string) => sideco(args, { cwd, env, stdin });
    try {
      await at(["init"]);
      // Known once the project is written in its home.
      const data = dataDir(cwd, env.SIDECO_HOME);
      expect((await at(["apply"], COMMANDE)).code).toBe(0);
      const url = (JSON.parse(readFileSync(join(data, "server.json"), "utf8")) as { url: string }).url;
      const before = (await at(["show", "passage-de-commande"])).out;
      const seq = Number(/seq (\d+)/.exec((await at(["status"])).out)?.[1]);
      expect(await at(["stop"])).toEqual({ code: 0, out: `stopped the companion at ${url}`, err: "" });
      expect(existsSync(join(data, "server.json"))).toBe(false);
      expect((await at(["stop"])).out).toBe("no companion is running for this workspace");
      expect((await at(["status"])).out).toContain("server     not running");
      expect((await at(["show", "passage-de-commande"])).out).toBe(before);

      const result = await at([
        "add",
        "event",
        "Stock réservé",
        "--col",
        "3",
        "--board",
        "passage-de-commande",
      ]);
      expect(result.out).toMatch(/^E\d+$/);
      expect(Number(/seq (\d+)/.exec((await at(["status"])).out)?.[1])).toBe(seq + 1);
    } finally {
      await at(["stop"]);
    }
  });

  test("boards are committable, sessions are not mixed into them", async () => {
    const { hook, data } = await project(COMMANDE);
    await hook({ hook_event_name: "SessionStart", source: "startup" });
    await hook({ hook_event_name: "UserPromptSubmit", prompt: "Continue" });
    const boards = readFileSync(join(data, "boards.jsonl"), "utf8");
    expect(boards).toContain("BoardCreated");
    expect(boards).not.toContain("PromptSubmitted");
    expect(readFileSync(join(data, "sessions.jsonl"), "utf8")).toContain("PromptSubmitted");
  });
});

describe("a companion nobody uses", () => {
  /** How long a companion nobody uses waits before it stops, here. */
  const GRACE_MS = 400;
  /** A workspace of its own, so stopping its companion leaves the others alone. */
  async function apart(): Promise<{ dir: string; run: (args: string[], stdin?: string) => Promise<Ran> }> {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "sideco-idle-")));
    const env = { SIDECO_IDLE_MS: String(GRACE_MS), ...apartHome(dir) };
    const run = (args: string[], stdin?: string) => sideco(args, { cwd: dir, env, stdin });
    await run(["init"]);
    return { dir, run };
  }
  const running = (dir: string): boolean => existsSync(join(apartHome(dir).SIDECO_HOME, "server.json"));
  /** Until the companion of `dir` has stopped: a load makes it later, never wrong (T475). */
  const stopped = (dir: string) => until(() => !running(dir), "the companion to stop by itself");
  /** That it stays is only seen by waiting: three graces, so a check of the idle watch falls in it. */
  const PAST_GRACE_MS = GRACE_MS * 3;

  test("stops by itself once the grace is over, and the next command starts it again", async () => {
    const { dir, run } = await apart();
    try {
      expect((await run(["url"])).code).toBe(0);
      expect(running(dir)).toBe(true);
      await stopped(dir);
      expect((await run(["url"])).code).toBe(0);
      expect(running(dir)).toBe(true);
    } finally {
      await run(["stop"]);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("stays while a session is open, and stops once it ends", async () => {
    const { dir, run } = await apart();
    const hookIn = (event: string) =>
      run(["hook"], JSON.stringify({ session_id: "idle-1", cwd: dir, hook_event_name: event }));
    try {
      await hookIn("SessionStart");
      expect(running(dir)).toBe(true);
      await Bun.sleep(PAST_GRACE_MS);
      expect(running(dir)).toBe(true);
      await hookIn("SessionEnd");
      await stopped(dir);
    } finally {
      await run(["stop"]);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("moving a project's boards (T322)", () => {
  test("`sideco data --move` lets the companion go, takes the boards to .sideco/ and back, and they read the same", async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "sideco-move-")));
    // A second project keeps the companion up once this one is let go.
    const other = realpathSync(mkdtempSync(join(tmpdir(), "sideco-other-")));
    const env = apartHome(dir);
    const run = (args: string[]) => sideco(args, { cwd: dir, env });
    try {
      await run(["init"]);
      expect((await run(["board", "new", "Plan", "--format", "kanban"])).code).toBe(0);
      const home = join(env.SIDECO_HOME, workspaces(env.SIDECO_HOME)[dir] ?? "?");
      const space = new URL((await run(["url"])).out);
      await sideco(["init"], { cwd: other, env });
      expect((await sideco(["board", "new", "Other"], { cwd: other, env })).out).toContain(space.origin);
      expect(await run(["data", "--move"])).toEqual({
        code: 0,
        out: `boards of ${dir} moved to ${join(dir, ".sideco")}`,
        err: "",
      });
      expect(existsSync(join(home, "boards.jsonl"))).toBe(false);
      // The companion that served the project before the move now writes where it went.
      const posted = await fetch(`${space.origin}${space.pathname.replace(/\/$/, "")}/api/commands`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          actor: "agent",
          commands: [{ kind: "create-board", board: "s", title: "Suite", format: "kanban" }],
        }),
      });
      expect(posted.status).toBe(200);
      expect(readFileSync(join(dir, ".sideco", "boards.jsonl"), "utf8")).toContain('"Suite"');
      expect((await run(["data", "--move"])).out).toBe(`boards of ${dir} moved to ${home}`);
      expect(existsSync(join(dir, ".sideco"))).toBe(false);
      expect((await run(["boards"])).out).toContain("Suite");
    } finally {
      // The move let this project go: the companion runs on for the other one, which stops it (T389).
      await run(["stop"]);
      await sideco(["stop"], { cwd: other, env });
      rmSync(dir, { recursive: true, force: true });
      rmSync(other, { recursive: true, force: true });
    }
  });
});

describe("a journal git could not merge (T358)", () => {
  test("a command says the line of the conflict and what to do, in one line, with no stack", async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "sideco-torn-")));
    const env = apartHome(dir);
    try {
      await sideco(["init"], { cwd: dir, env });
      const journal = join(env.SIDECO_HOME, workspaces(env.SIDECO_HOME)[dir] ?? "?", "boards.jsonl");
      writeFileSync(journal, "<<<<<<< HEAD\n=======\n>>>>>>> bob\n");
      expect(await sideco(["boards"], { cwd: dir, env })).toEqual({
        code: 1,
        out: "",
        err: `sideco: ${journal}:1 holds a git conflict marker; keep one side of the conflict, then start again`,
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("a link the page cannot open (T594)", () => {
  test("sideco note writes it, then warns on stderr of each file and card that leads nowhere", async () => {
    const { cwd, run } = await project('board new "Ideas" --id ideas --format kanban\nadd task "Kept"\n');
    mkdirSync(join(cwd, "docs"));
    writeFileSync(join(cwd, "docs", "here.md"), "x");
    Bun.spawnSync(["git", "init", "-q"], { cwd });
    Bun.spawnSync(["git", "add", "docs/here.md"], { cwd });
    const noted = await run(["note", "docs/here.md docs/x.md #T1 #T999", "--board", "ideas"]);
    expect(noted.code).toBe(0);
    expect(noted.err).toBe(
      "warning: docs/x.md is not a file of the repository\nwarning: #T999 is on no board",
    );
    expect((await run(["show", "ideas"])).out).toContain("docs/x.md");
  });
});
