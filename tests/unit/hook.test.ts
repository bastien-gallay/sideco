import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseBatch } from "../../src/cli/argv.ts";
import { type Server, WAIT_LEG_MS } from "../../src/cli/client.ts";
import {
  CONTEXT_LIMIT,
  GREETING,
  type HookResult,
  reminder,
  runHook,
  sessionDir,
  summarize,
} from "../../src/cli/hook.ts";
import { hookLogPath } from "../../src/cli/hook-log.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import type { Actor } from "../../src/domain/events.ts";
import { homeDir } from "../../src/server/home.ts";
import { handler } from "../../src/server/http.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { ORDERING, T0 } from "../support.ts";

const BASE = "http://127.0.0.1:1";
let dir: string;
let hub: Hub;
let server: Server;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "sideco-hook-"));
  hub = new Hub(memoryJournal(), () => new Date(T0));
  const handle = handler({
    hub,
    page: { html: "", build: "", worker: "" },
    root: "/repo",
    siteDir: join(dir, "site"),
  });
  server = {
    url: BASE,
    links: "go",
    fetch: (url, init) =>
      handle(new Request(url, { ...init, headers: { host: "127.0.0.1:1", ...init?.headers } })),
  };
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  // What a session was told, kept by a hook run with the home the whole run shares (T572).
  rmSync(join(homeDir(), "reminded"), { recursive: true, force: true });
});

/** Fires a hook the way Claude Code does: one JSON object, the common fields filled in. */
function fire(
  event: string,
  fields: Record<string, unknown> = {},
  options: { env?: Record<string, string>; rewake?: boolean } = {},
): Promise<HookResult> {
  const input = {
    session_id: "s1",
    transcript_path: "/t.jsonl",
    cwd: "/repo",
    hook_event_name: event,
    permission_mode: "default",
    ...fields,
  };
  // A home of its own each test: what a session was told is kept there (T572).
  const env = { SIDECO_HOME: join(dir, "home"), ...options.env };
  return runHook(input, env, options.rewake ?? false, async () => server);
}

const human = (script: string): void => {
  hub.dispatch(parseBatch(script, "commande").map(parseCommand), { actor: "human" as Actor });
};
const agent = (script: string): void => {
  hub.dispatch(parseBatch(script, "commande").map(parseCommand), { actor: "agent" as Actor, session: "s1" });
};
const session = (): NonNullable<(typeof hub.workspace.sessions)[number]> => {
  const found = hub.workspace.sessions.find((s) => s.id === "s1");
  if (!found) throw new Error("session s1 was not recorded");
  return found;
};
const context = (result: HookResult): string => {
  const parsed = JSON.parse(result.stdout ?? "{}") as { hookSpecificOutput?: { additionalContext?: string } };
  return parsed.hookSpecificOutput?.additionalContext ?? "";
};
const QUIET = { exitCode: 0 };

describe("the session trace", () => {
  test("SessionStart records the session, gives later commands its id, and tells the agent the companion is there", async () => {
    agent(ORDERING);
    const envFile = join(dir, "env");
    writeFileSync(envFile, "export OTHER=1\n");
    const result = await fire("SessionStart", { source: "startup" }, { env: { CLAUDE_ENV_FILE: envFile } });
    expect(session().cwd).toBe("/repo");
    // The session id for later `sideco` calls, and the launcher on PATH so the agent can type `sideco`.
    const bin = join(import.meta.dir, "..", "..", "bin");
    expect(readFileSync(envFile, "utf8")).toBe(
      `export OTHER=1\nexport SIDECO_SESSION='s1'\nexport PATH='${bin}':"$PATH"\n`,
    );
    expect(existsSync(join(bin, "sideco"))).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain(BASE);
    expect(result.stdout).toContain("commande (event-storming)");
    // Nobody looks at the board yet: the agent opens it itself when the user wants to model.
    expect(result.stdout).toContain(
      "The page is not open: run `sideco open` before you model with the user.",
    );
  });

  test("SessionStart says when the user already has the page open", async () => {
    hub.subscribe(() => {});
    const result = await fire("SessionStart", { source: "startup" });
    expect(result.stdout).toContain("The user has the page open.");
    expect(result.stdout).not.toContain("sideco open");
  });

  test("a prompt opens a turn; tools show as steps with a one-line summary", async () => {
    await fire("UserPromptSubmit", { prompt: "Modélise le passage de commande\navec les règles" });
    await fire("PreToolUse", {
      tool_name: "Read",
      tool_use_id: "t1",
      tool_input: { file_path: "/repo/src/order.ts" },
    });
    await fire("PostToolUse", {
      tool_name: "Read",
      tool_use_id: "t1",
      tool_input: { file_path: "/repo/src/order.ts" },
      tool_response: { content: "…" },
    });
    await fire("PreToolUse", {
      tool_name: "Bash",
      tool_use_id: "t2",
      tool_input: { command: "bun test\n# second line", description: "Run tests" },
    });
    await fire("PostToolUseFailure", {
      tool_name: "Bash",
      tool_use_id: "t2",
      tool_input: { command: "bun test" },
      error: "exit 1",
    });
    const turn = session().turns[0];
    expect(turn?.prompt).toBe("Modélise le passage de commande\navec les règles");
    expect(turn?.tools.map((t) => `${t.tool} ${t.summary} ${t.status}`)).toEqual([
      "Read src/order.ts ok",
      "Bash bun test failed",
    ]);
    expect(session().status).toBe("thinking");
  });

  test("the output of a tool never reaches the journal", async () => {
    await fire("PreToolUse", { tool_name: "Bash", tool_use_id: "t1", tool_input: { command: "cat .env" } });
    await fire("PostToolUse", {
      tool_name: "Bash",
      tool_use_id: "t1",
      tool_input: { command: "cat .env" },
      tool_response: { stdout: "SECRET=hunter2" },
    });
    expect(JSON.stringify(hub.events)).not.toContain("hunter2");
  });

  test("a TodoWrite call becomes the todo list", async () => {
    const todos = [
      { content: "Écrire les tests", status: "completed", activeForm: "Écriture des tests" },
      { content: "Brancher les hooks", status: "in_progress", activeForm: "Branchement" },
      { content: "", status: "pending" },
      { content: "Statut inconnu", status: "blocked" },
      "pas un objet",
    ];
    await fire("PostToolUse", { tool_name: "TodoWrite", tool_use_id: "t1", tool_input: { todos } });
    expect(session().todos).toEqual([
      { text: "Écrire les tests", status: "completed" },
      { text: "Brancher les hooks", status: "in_progress" },
    ]);
  });

  test("tasks created and completed by the harness become todos too", async () => {
    await fire("TaskCreated", { task_id: "7", task_subject: "Publier le site" });
    await fire("TaskCompleted", { task_id: "7", task_subject: "Publier le site" });
    expect(session().todos).toEqual([{ id: "7", text: "Publier le site", status: "completed" }]);
  });

  test("a notification means the agent is waiting for the human; Stop ends the turn", async () => {
    await fire("UserPromptSubmit", { prompt: "go" });
    await fire("Notification", {
      message: "Claude needs your permission to use Bash",
      notification_type: "permission_prompt",
    });
    expect(session()).toMatchObject({
      status: "waiting",
      statusDetail: "Claude needs your permission to use Bash",
    });
    await fire("Stop", { stop_hook_active: false, last_assistant_message: "Fini." });
    expect(session().status).toBe("idle");
    expect(session().turns[0]?.ended).toBe(true);
  });

  test("Stop keeps Claude's last words on the turn, clipped, not refused (T377)", async () => {
    await fire("UserPromptSubmit", { prompt: "go" });
    await fire("Stop", { last_assistant_message: "  Fini : T2 est livrée.  " });
    expect(session().turns[0]?.reply).toBe("Fini : T2 est livrée.");
    await fire("UserPromptSubmit", { prompt: "encore" });
    await fire("Stop", { last_assistant_message: "y".repeat(5000) });
    expect(session().turns[1]?.reply).toHaveLength(2000);
    // A turn that says nothing keeps no words.
    await fire("UserPromptSubmit", { prompt: "rien" });
    await fire("Stop", {});
    expect(session().turns[2]?.reply).toBeUndefined();
  });

  test("a turn an API error cut (StopFailure) ends too, the error not kept as Claude's words, and its wake parks (T568)", async () => {
    hub.subscribe(() => {});
    await fire("UserPromptSubmit", { prompt: "go" });
    const failure = { last_assistant_message: "API Error: Your computer went to sleep mid-response" };
    await fire("StopFailure", failure);
    expect(session().status).toBe("idle");
    expect(session().turns[0]?.ended).toBe(true);
    expect(session().turns[0]?.reply).toBeUndefined();
    const parked = fire("StopFailure", failure, { rewake: true });
    await Bun.sleep(5);
    expect(hub.listening).toBe(1);
    human('board new "Commande" --id commande\npass --to agent');
    expect((await parked).exitCode).toBe(2);
  });

  test("a long prompt is clipped, not refused", async () => {
    await fire("UserPromptSubmit", { prompt: "x".repeat(5000) });
    expect(session().turns[0]?.prompt).toHaveLength(2000);
  });
});

describe("the session goes by the name Claude Code gives it (T195)", () => {
  const title = (name: string): string =>
    `${JSON.stringify({ type: "custom-title", customTitle: name, sessionId: "s1" })}\n`;
  const said = (text: string): string =>
    `${JSON.stringify({ type: "user", message: { role: "user", content: text }, sessionId: "s1" })}\n`;

  test("at start and at each prompt, the last title of the transcript names the session", async () => {
    const transcript = join(dir, "s1.jsonl");
    writeFileSync(
      transcript,
      title("sideco-e3") + said("bonjour") + title("sideco-strat") + said("on avance"),
    );
    await fire("SessionStart", { source: "resume", transcript_path: transcript });
    expect(session().name).toBe("sideco-strat");

    writeFileSync(transcript, title("sideco-plan") + said("renommée"), { flag: "a" });
    await fire("UserPromptSubmit", { prompt: "suite", transcript_path: transcript });
    expect(session().name).toBe("sideco-plan");
    expect(session().turns.at(-1)?.prompt).toBe("suite");
    const named = hub.events.filter((e) => e.event === "SessionNamed").length;
    await fire("UserPromptSubmit", { prompt: "encore", transcript_path: transcript });
    expect(hub.events.filter((e) => e.event === "SessionNamed")).toHaveLength(named);
  });

  test("the title is found at the end of a transcript of tens of megabytes", async () => {
    const transcript = join(dir, "s1.jsonl");
    writeFileSync(
      transcript,
      title("ancien") + said("x".repeat(20_000_000)) + title("sideco-ui") + said("ok"),
    );
    await fire("UserPromptSubmit", { prompt: "go", transcript_path: transcript });
    expect(session().name).toBe("sideco-ui");
  });

  test("no transcript, no title, a broken line or an overlong title: the prompt is still told", async () => {
    await fire("UserPromptSubmit", { prompt: "un", transcript_path: join(dir, "absent.jsonl") });
    const transcript = join(dir, "s1.jsonl");
    writeFileSync(transcript, `${said("bonjour")}{"type":"custom-title","customTi\n`);
    await fire("UserPromptSubmit", { prompt: "deux", transcript_path: transcript });
    expect(session().name).toBeUndefined();
    writeFileSync(transcript, title("n".repeat(200)), { flag: "a" });
    await fire("UserPromptSubmit", { prompt: "trois", transcript_path: transcript });
    expect(session().name).toHaveLength(60);
    expect(session().turns.map((t) => t.prompt)).toEqual(["un", "deux", "trois"]);
  });
});

describe("bringing the human's changes back to the agent", () => {
  beforeEach(() => agent(ORDERING));

  test("the next prompt carries what the human changed on the board, once", async () => {
    human('rename E1 "Commande validée"\nrm H1');
    const first = await fire("UserPromptSubmit", { prompt: "et maintenant ?" });
    expect(JSON.parse(first.stdout ?? "")).toMatchObject({
      hookSpecificOutput: { hookEventName: "UserPromptSubmit" },
    });
    expect(context(first)).toContain('~ E1 renamed "Commande passée" → "Commande validée"');
    expect(context(first)).toContain("− H1 hotspot");
    expect(context(first)).toContain("sideco show");
    expect(context(await fire("UserPromptSubmit", { prompt: "encore" }))).not.toContain("Commande validée");
  });

  test("with nothing changed, a prompt carries where the companion is once, a tool nothing", async () => {
    expect(context(await fire("UserPromptSubmit", { prompt: "bonjour" }))).toBe(reminder(BASE, "go"));
    // Said once, it is not said again while the address stays and the human wrote nothing (T572).
    expect(await fire("UserPromptSubmit", { prompt: "encore" })).toEqual(QUIET);
    expect(await fire("PreToolUse", { tool_name: "Read", tool_use_id: "t1", tool_input: {} })).toEqual(QUIET);
    expect(await fire("PostToolUse", { tool_name: "Read", tool_use_id: "t1", tool_input: {} })).toEqual(
      QUIET,
    );
  });

  test("where the companion is: said at the start, then when it moves or the human wrote (T572)", async () => {
    expect(context(await fire("SessionStart", { source: "startup" }))).toContain(reminder(BASE, "go"));
    expect(await fire("UserPromptSubmit", { prompt: "bonjour" })).toEqual(QUIET);
    // Another line, as from a companion that links otherwise after a restart: said again.
    server = { ...server, links: "hash" };
    expect(context(await fire("UserPromptSubmit", { prompt: "ailleurs" }))).toBe(reminder(BASE, "hash"));
    expect(await fire("UserPromptSubmit", { prompt: "rien" })).toEqual(QUIET);
    // Each session is told on its own.
    expect(context(await fire("UserPromptSubmit", { prompt: "moi", session_id: "s2" }))).toBe(
      reminder(BASE, "hash"),
    );
  });

  test("a start, a resume, a compaction: told again, even when the start did not get through (T572)", async () => {
    await fire("UserPromptSubmit", { prompt: "avant" });
    const ok = server;
    // The companion answers the start's post, then not its welcome: the hook stays quiet.
    server = {
      ...ok,
      fetch: (url, init) =>
        String(url).includes("/health") ? Promise.reject(new Error("lent")) : ok.fetch(url, init),
    };
    expect(await fire("SessionStart", { source: "compact" })).toEqual(QUIET);
    server = ok;
    expect(context(await fire("UserPromptSubmit", { prompt: "après" }))).toBe(reminder(BASE, "go"));
  });

  test("said again every twenty prompts, a turn rewound or a hook cut short may have lost it (T572)", async () => {
    await fire("SessionStart", { source: "startup" });
    const told: boolean[] = [];
    for (let k = 1; k <= 40; k++)
      told.push(context(await fire("UserPromptSubmit", { prompt: `p${k}` })) !== "");
    expect(told.filter(Boolean)).toHaveLength(2);
    expect(told[19]).toBe(true);
  });

  test("where the human writes is not news enough to say the line again; a session's end forgets it (T572)", async () => {
    await fire("SessionStart", { source: "startup" });
    hub.typing.set("tab", { board: "commande", what: "reply", on: "N1" });
    const prompt = context(await fire("UserPromptSubmit", { prompt: "et là ?" }));
    expect(prompt).not.toBe("");
    expect(prompt.includes(reminder(BASE, "go"))).toBe(false);
    await fire("SessionEnd");
    expect(context(await fire("UserPromptSubmit", { prompt: "reprise" }))).toContain(reminder(BASE, "go"));
  });

  test("a prompt after the human wrote says where the companion is, and how to link what a reply cites", async () => {
    await fire("UserPromptSubmit", { prompt: "avant" });
    human('rename E1 "Commande validée"');
    const told = context(await fire("UserPromptSubmit", { prompt: "go" }));
    expect(told.startsWith(reminder(BASE, "go"))).toBe(true);
    expect(told).toContain("Commande validée");
    expect(reminder(BASE, "go")).toContain(BASE);
    expect(reminder(BASE, "go")).toContain(`(${BASE}/go/BOARD/E1)`);
    expect(reminder(BASE, "go").split("\n")).toHaveLength(1);
    // A companion older than /go/ answers 404 there: the page's own links instead (T393).
    expect(reminder(BASE, "hash")).toContain(`(${BASE}/#/b/BOARD/E1)`);
  });

  test("mid-turn, the agent is interrupted only when the human hands over", async () => {
    human('rename E1 "Commande validée"');
    expect(await fire("PostToolUse", { tool_name: "Read", tool_use_id: "t1", tool_input: {} })).toEqual(
      QUIET,
    );
    human('pass --to agent "regarde E1"');
    const told = await fire("PostToolUse", { tool_name: "Read", tool_use_id: "t2", tool_input: {} });
    expect(JSON.parse(told.stdout ?? "")).toMatchObject({
      hookSpecificOutput: { hookEventName: "PostToolUse" },
    });
    expect(context(told)).toContain("Commande validée");
    expect(context(told)).toContain("The human passed you the turn: regarde E1");
    expect(await fire("PostToolUse", { tool_name: "Read", tool_use_id: "t3", tool_input: {} })).toEqual(
      QUIET,
    );
  });

  test("the context stays under Claude Code's cap, and says it was cut", async () => {
    human(
      Array.from(
        { length: 120 },
        (_, i) => `add event "${"Événement très détaillé ".repeat(6)}${i}" --col ${i + 3}`,
      ).join("\n"),
    );
    const told = context(await fire("UserPromptSubmit", { prompt: "go" }));
    expect(told.length).toBeLessThanOrEqual(CONTEXT_LIMIT);
    expect(CONTEXT_LIMIT).toBeLessThanOrEqual(10_000);
    expect(told).toContain("more lines were cut");
    expect(told).toContain("sideco show");
  });

  test("with no page open the wake parks all the same: another session may hand over (T568)", async () => {
    await fire("SessionStart");
    const parked = fire("Stop", {}, { rewake: true });
    await Bun.sleep(5);
    expect(hub.listening).toBe(1);
    hub.dispatch(parseBatch('pass "Relis E1" --to agent --for s1', "commande").map(parseCommand), {
      actor: "agent" as Actor,
      session: "s2",
    });
    const woken = await parked;
    expect(woken.exitCode).toBe(2);
    expect(woken.stderr).toContain("Relis E1");
  });

  test("an unattended session (claude -p) is never parked: it must be free to exit", async () => {
    hub.subscribe(() => {});
    const result = await fire("Stop", {}, { rewake: true, env: { CLAUDE_CODE_SESSION_ATTENDED: "0" } });
    expect(result).toEqual(QUIET);
    expect(hub.listening).toBe(0);
  });

  test("the wake parked at a session's start may start the companion, as the start itself does (T336)", async () => {
    const asked: boolean[] = [];
    const locate = async (_cwd: string, start: boolean) => {
      asked.push(start);
      return undefined;
    };
    const input = { session_id: "s1", cwd: "/repo", hook_event_name: "SessionStart", source: "resume" };
    await runHook(input, {}, true, locate);
    expect(asked).toEqual([true]);
  });

  test("a session's start then a turn's end leave one wait, not two: the newer wins (T336)", async () => {
    hub.subscribe(() => {});
    const atStart = fire("SessionStart", { source: "resume" }, { rewake: true });
    await Bun.sleep(5);
    expect(hub.listening).toBe(1);
    const atStop = fire("Stop", {}, { rewake: true });
    expect(await atStart).toEqual(QUIET);
    await Bun.sleep(5);
    expect(hub.listening).toBe(1);
    human("pass --to agent");
    expect((await atStop).exitCode).toBe(2);
    expect(hub.listening).toBe(0);
  });

  test("a hand-over from another session wakes once, with its words, then the next wait parks (T387)", async () => {
    hub.subscribe(() => {});
    await fire("SessionStart");
    const fromOther = (script: string) =>
      hub.dispatch(parseBatch(script, "commande").map(parseCommand), {
        actor: "agent" as Actor,
        session: "s2",
      });
    fromOther('pass "Relis E1" --to agent --for s1');
    const woken = await fire("Stop", {}, { rewake: true });
    expect(woken.exitCode).toBe(2);
    expect(woken.stderr).toContain("Relis E1");
    // Told once: the next wait parks instead of waking again with nothing to say.
    const parked = fire("Notification", { notification_type: "idle_prompt" }, { rewake: true });
    await Bun.sleep(5);
    expect(hub.listening).toBe(1);
    human("pass --to agent");
    expect((await parked).exitCode).toBe(2);
  });

  test("the wake leaves a line in hooks.log, what came of it and never the hand-over's words (T568)", async () => {
    hub.subscribe(() => {});
    // A home of its own: the run's log is shared by every test.
    const env = { SIDECO_HOME: join(dir, "home") };
    mkdirSync(env.SIDECO_HOME);
    const parked = fire("Stop", {}, { rewake: true, env });
    await Bun.sleep(5);
    human('pass "Mot de passe 1234" --to agent');
    expect((await parked).exitCode).toBe(2);
    const log = readFileSync(hookLogPath(env), "utf8");
    expect(log).toMatch(/^\S+ Stop rewake s1 waits\n\S+ Stop rewake s1 passed\n$/);
    expect(log).not.toContain("1234");
  });

  test("a hand-over from another session with no words still says it was passed (T387)", async () => {
    hub.subscribe(() => {});
    await fire("SessionStart");
    hub.dispatch(parseBatch("pass --to agent --for s1", "commande").map(parseCommand), {
      actor: "agent" as Actor,
      session: "s2",
    });
    const result = await fire("Stop", {}, { rewake: true });
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("Another session passed you the turn.");
  });

  test("an idle agent is woken when the human hands over: exit code 2, the changes on stderr", async () => {
    hub.subscribe(() => {});
    const parked = fire("Stop", {}, { rewake: true });
    await Bun.sleep(5);
    expect(hub.listening).toBe(1);
    human('rename E1 "Commande validée"\npass --to agent');
    const woken = await parked;
    expect(woken.exitCode).toBe(2);
    expect(woken.stderr).toContain("Commande validée");
    expect(woken.stderr).toContain("The human passed you the turn.");
    expect(woken.stdout).toBeUndefined();
  });

  test("an agent idle for long stays parked: one short request after another, until the hand-over", async () => {
    const asked: number[] = [];
    const watched: (string | null)[] = [];
    const answers = ["timeout", "timeout", "passed"];
    const slow: Server = {
      url: BASE,
      links: "go",
      fetch: async (url) => {
        const query = new URL(String(url)).searchParams;
        watched.push(query.get("watched"));
        asked.push(Number(query.get("timeout")));
        const outcome = answers.shift() ?? "timeout";
        return Response.json({ outcome, text: outcome === "passed" ? "The human passed you the turn." : "" });
      },
    };
    const input = { session_id: "s1", cwd: "/repo", hook_event_name: "Stop" };
    const woken = await runHook(input, {}, true, async () => slow);
    expect(woken.exitCode).toBe(2);
    expect(woken.stderr).toContain("The human passed you the turn.");
    expect(asked).toEqual([WAIT_LEG_MS, WAIT_LEG_MS, WAIT_LEG_MS]);
    // No page is asked for: one that is not there, or reloads, never ends the wake (T568).
    expect(watched).toEqual([null, null, null]);
  });

  test("a parked hook leaves quietly when the human types in the terminal instead", async () => {
    hub.subscribe(() => {});
    const parked = fire("Stop", {}, { rewake: true });
    await Bun.sleep(5);
    await fire("UserPromptSubmit", { prompt: "je reprends ici" });
    expect(await parked).toEqual(QUIET);
  });

  test("a parked hook leaves quietly when the session ends: nobody is left to wake", async () => {
    hub.subscribe(() => {});
    const parked = fire("Stop", {}, { rewake: true });
    await Bun.sleep(5);
    expect(hub.listening).toBe(1);
    await fire("SessionEnd", { reason: "prompt_input_exit" });
    expect(await parked).toEqual(QUIET);
    expect(hub.listening).toBe(0);
    expect(hub.workspace.sessions[0]?.status).toBe("ended");
  });

  test("parking records nothing: the turn end is the other Stop hook's job", async () => {
    const seq = hub.workspace.seq;
    hub.subscribe(() => {});
    const parked = fire("Stop", {}, { rewake: true });
    await Bun.sleep(5);
    expect(hub.workspace.seq).toBe(seq);
    hub.abandon("s1");
    await parked;
  });
});

describe("diagrams in the agent's reply", () => {
  const reply =
    "Voici le flux :\n\n```mermaid\nflowchart TD\n  A[Recevoir] --> B{En stock ?}\n  B -->|oui| C([Expédier])\n```\n";

  test("a flowchart in the last message becomes an editable board", async () => {
    await fire("Stop", { last_assistant_message: reply });
    const board = hub.workspace.boards[0];
    expect(board).toMatchObject({ format: "flow", title: "Capture · Recevoir" });
    expect(board?.elements.map((e) => e.label)).toEqual(["Recevoir", "En stock ?", "Expédier"]);
    expect(board?.elements.every((e) => e.by === "agent")).toBe(true);
  });

  test("the same diagram is captured once", async () => {
    await fire("Stop", { last_assistant_message: reply });
    await fire("Stop", { last_assistant_message: reply });
    expect(hub.workspace.boards).toHaveLength(1);
  });
});

describe("a hook never gets in the agent's way", () => {
  test("no companion for this project: silence", async () => {
    const result = await runHook(
      { session_id: "s1", cwd: "/elsewhere", hook_event_name: "UserPromptSubmit", prompt: "x" },
      {},
      false,
      async () => undefined,
    );
    expect(result).toEqual(QUIET);
  });

  test("a companion that fails or answers nonsense: silence", async () => {
    const broken: Server = {
      url: BASE,
      links: "go",
      fetch: async () => {
        throw new Error("connection refused");
      },
    };
    const garbled: Server = {
      url: BASE,
      links: "go",
      fetch: async () => new Response("<html>oops</html>", { status: 502 }),
    };
    for (const failing of [broken, garbled]) {
      for (const event of ["SessionStart", "UserPromptSubmit", "PostToolUse", "Stop"]) {
        const result = await runHook(
          { session_id: "s1", cwd: "/repo", hook_event_name: event, prompt: "x" },
          {},
          false,
          async () => failing,
        );
        expect(result).toEqual(QUIET);
      }
    }
    // The wake, though, waits for a companion out of reach as once parked: listen's tests say so (T568).
  });

  test("an input without a session, or an event this build does not know: silence, nothing recorded", async () => {
    expect(
      await runHook(
        { cwd: "/repo", hook_event_name: "UserPromptSubmit", prompt: "x" },
        {},
        false,
        async () => server,
      ),
    ).toEqual(QUIET);
    expect(await fire("PreCompact", { trigger: "auto" })).toEqual(QUIET);
    expect(hub.workspace.seq).toBe(0);
  });

  test("only SessionStart may start the companion; the other hooks use it if it runs", async () => {
    const asked: boolean[] = [];
    const locate = async (_cwd: string, start: boolean): Promise<Server | undefined> => {
      asked.push(start);
      return server;
    };
    const input = { session_id: "s1", cwd: "/repo" };
    await runHook({ ...input, hook_event_name: "SessionStart" }, {}, false, locate);
    await runHook({ ...input, hook_event_name: "UserPromptSubmit", prompt: "x" }, {}, false, locate);
    await runHook({ ...input, hook_event_name: "Stop" }, {}, false, locate);
    expect(asked).toEqual([true, false, false]);
  });
});

describe("the workspace of a session that went elsewhere (T546)", () => {
  const bases: string[] = [];
  afterEach(() => {
    for (const base of bases.splice(0)) rmSync(base, { recursive: true, force: true });
  });
  const places = () => {
    const base = realpathSync(mkdtempSync(join(tmpdir(), "sideco-where-")));
    bases.push(base);
    for (const dir of ["project/.sideco", "other/.sideco", "elsewhere"])
      mkdirSync(join(base, dir), { recursive: true });
    return { project: join(base, "project"), other: join(base, "other"), elsewhere: join(base, "elsewhere") };
  };

  test("a cd to a folder of no workspace, or of another, keeps the hooks on the one Claude Code started in", () => {
    const { project, other, elsewhere } = places();
    expect(sessionDir({ CLAUDE_PROJECT_DIR: project }, elsewhere)).toBe(project);
    expect(sessionDir({ CLAUDE_PROJECT_DIR: project }, other)).toBe(project);
  });

  test("started outside any workspace, or by an older Claude Code, the session finds the one it stands in", () => {
    const { other, elsewhere } = places();
    expect(sessionDir({ CLAUDE_PROJECT_DIR: elsewhere }, other)).toBe(other);
    expect(sessionDir({}, other)).toBe(other);
  });

  test("the end of a tool run after the cd, and of the turn, reach the session's companion", async () => {
    const { project, elsewhere } = places();
    const asked: string[] = [];
    const locate = async (cwd: string): Promise<Server | undefined> => {
      asked.push(cwd);
      return undefined;
    };
    const env = { CLAUDE_PROJECT_DIR: project };
    for (const hook_event_name of ["PostToolUse", "Stop"])
      await runHook({ session_id: "s1", cwd: elsewhere, hook_event_name }, env, false, locate);
    expect(asked).toEqual([project, project]);
  });
});

describe("summarize", () => {
  test.each([
    [{ tool_input: { file_path: "/repo/src/a.ts" } }, "src/a.ts"],
    [{ tool_input: { file_path: "/elsewhere/b.ts" } }, "../elsewhere/b.ts"],
    [{ tool_input: { command: "git status\n&& echo done" } }, "git status"],
    [{ tool_input: { pattern: "TODO", path: "/repo/src" } }, "TODO in src"],
    [{ tool_input: { pattern: "TODO" } }, "TODO"],
    [{ tool_input: { description: "Explore the layout code", prompt: "long…" } }, "Explore the layout code"],
    [{ tool_input: { url: "https://example.com" } }, "https://example.com"],
    [{ tool_input: {} }, ""],
    [{}, ""],
    [{ tool_input: "not an object" }, ""],
  ])("%j → %j", (input, summary) => {
    expect(summarize(input, "/repo")).toBe(summary);
  });

  test("is clipped to one short line", () => {
    const summary = summarize({ tool_input: { command: "x".repeat(500) } }, "/repo");
    expect(summary).toHaveLength(200);
    expect(summary.endsWith("…")).toBe(true);
  });
});

describe("the newcomer's greeting (T529)", () => {
  // Under the tests' own home, which their preload makes (tests/home.ts).
  const MARK = join(homeDir(), "welcomed");
  beforeEach(() => rmSync(MARK, { force: true }));
  const start = (env: Record<string, string>, found: Server | null = server, rewake = false) =>
    runHook(
      { session_id: "s1", cwd: "/repo", hook_event_name: "SessionStart", source: "startup" },
      env,
      rewake,
      async () => found ?? undefined,
    );
  const said = (result: HookResult): string | undefined =>
    (JSON.parse(result.stdout ?? "{}") as { systemMessage?: string }).systemMessage;

  test("the first session greets the user, under Claude Code's banner; the next ones do not", async () => {
    const env = {};
    const first = await start(env);
    expect(said(first)).toBe(GREETING);
    expect(context(first)).toContain(BASE);
    expect(existsSync(MARK)).toBe(true);
    const next = await start(env);
    expect(said(next)).toBeUndefined();
    expect(context(next)).toContain(BASE);
  });

  test("a project with no board yet greets the newcomer too, and says nothing more", async () => {
    const env = {};
    expect(said(await start(env, null))).toBe(GREETING);
    expect(await start(env, null)).toEqual(QUIET);
  });

  test("a companion too slow to answer leaves the greeting for the next session", async () => {
    const slow: Server = {
      ...server,
      fetch: async () => {
        throw new Error("timed out");
      },
    };
    expect(await start({}, slow)).toEqual(QUIET);
    expect(existsSync(MARK)).toBe(false);
    expect(said(await start({}))).toBe(GREETING);
  });

  test("neither a session nobody sits in front of, nor the parked wake, takes the greeting", async () => {
    const env = {};
    expect(await start({ ...env, CLAUDE_CODE_SESSION_ATTENDED: "0" }, null)).toEqual(QUIET);
    expect(await start(env, null, true)).toEqual(QUIET);
    expect(existsSync(MARK)).toBe(false);
  });
});
