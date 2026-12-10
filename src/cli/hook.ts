/**
 * The Claude Code side of the loop. Each hook event arrives as JSON on stdin and
 * leaves as a fact for the journal; two of them also bring the human's changes
 * back into the agent's context.
 *
 * A hook must never get in the agent's way: with no workspace, no server, or any
 * failure at all, this exits 0 and says nothing.
 */
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { captureCommands, captureDiagrams } from "../domain/capture.ts";
import { LIMITS } from "../domain/commands.ts";
import { frameChanges } from "../domain/framed.ts";
import { type Links, linkOf } from "../domain/links.ts";
import { selfDir } from "../self.ts";
import { homeDir } from "../server/where.ts";
import type { WireCommand } from "./argv.ts";
import { ensureServer, findRoot, findServer, get, listen, post, type Server, sendAsHook } from "./client.ts";
import { logHook } from "./hook-log.ts";
import { sessionTitle } from "./session-title.ts";

type Input = Record<string, unknown>;

/** The Claude Code events this reacts to; `hooks/hooks.json` registers exactly these. */
export const HOOK_EVENTS = [
  "SessionStart",
  "UserPromptSubmit",
  "PreToolUse",
  "PostToolUse",
  "PostToolUseFailure",
  "TaskCreated",
  "TaskCompleted",
  "Notification",
  "Stop",
  "StopFailure",
  "SessionEnd",
] as const;

/** Where the `sideco` launcher lives, so a session can call it by name. */
const BIN_DIR = selfDir();

const HOOK_TIMEOUT_MS = 1500;
/**
 * How long a session at rest stays reachable from the page: a working day, lunch
 * and meetings included. `hooks/hooks.json` gives the parked hook a little more.
 */
export const REWAKE_WAIT_MS = 12 * 60 * 60 * 1000;
export { CONTEXT_LIMIT } from "../domain/framed.ts";
/** Finds the companion for a directory; `start` says whether it may be started. */
export type Locate = (cwd: string, start: boolean) => Promise<Server | undefined>;

const locateCompanion: Locate = async (cwd, start) => {
  const root = findRoot(cwd);
  if (!root) return undefined;
  return start ? ensureServer(root) : findServer(root);
};

/** What a hook invocation produced: text for stdout, and whether to wake the agent. */
export interface HookResult {
  stdout?: string;
  stderr?: string;
  exitCode: number;
}

const QUIET: HookResult = { exitCode: 0 };

export async function runHook(
  input: Input,
  env: Record<string, string | undefined>,
  rewake: boolean,
  locate: Locate = locateCompanion,
): Promise<HookResult> {
  try {
    return await react(input, env, rewake, locate);
  } catch (error) {
    if (env.SIDECO_DEBUG) console.error(error);
    const event = `${str(input.hook_event_name) ?? "hook"}${rewake ? " rewake" : ""}`;
    logHook(env, { event, session: str(input.session_id), said: `error: ${String(error)}` });
    return QUIET;
  }
}

async function react(
  input: Input,
  env: Record<string, string | undefined>,
  rewake: boolean,
  locate: Locate,
): Promise<HookResult> {
  const session = str(input.session_id);
  const cwd = str(input.cwd) ?? process.cwd();
  if (!session) return QUIET;
  const event = str(input.hook_event_name);
  // At a session's start, the wake parked beside it may run first: either may start the companion (T336).
  const where = sessionDir(env, cwd);
  const server = await locate(where, event === "SessionStart");
  // A newcomer is greeted once, by the session's start, a project with no board yet included (T529).
  if (!server) return said(greeting(event, rewake, env));
  // Parked for hours, it finds the companion again wherever a restart put it (T547).
  if (rewake) return parkWake(env, event, server, session, () => locate(where, false));
  const send = (commands: WireCommand[]): Promise<unknown> =>
    post(server, "agent", session, commands, HOOK_TIMEOUT_MS);

  switch (event) {
    case "SessionStart": {
      // A start, a resume or a compaction: what the session was told may be gone, so it is told again (T572).
      forget(env, session);
      await send([{ kind: "session-start", cwd: where }, ...named(input)]);
      exportSession(env, session);
      const line = reminder(server.url, server.links);
      const welcomed = `${await welcome(server)}\n${line}`;
      // Greeted last: a companion too slow to answer leaves the greeting for the next session.
      const told = said(greeting(event, rewake, env), event, welcomed);
      remind(env, session, line, 0);
      return told;
    }
    case "UserPromptSubmit": {
      await send([...named(input), { kind: "prompt", text: clip(str(input.prompt) ?? "", LIMITS.prompt) }]);
      const found = await news(server, session, false);
      return context(
        event,
        joined(found),
        promptLead(env, session, reminder(server.url, server.links), found.text),
      );
    }
    case "PreToolUse":
      await send([
        { kind: "tool-start", call: callId(input), tool: toolName(input), summary: summarize(input, where) },
      ]);
      return QUIET;
    case "PostToolUse": {
      const commands: WireCommand[] = [{ kind: "tool-finish", call: callId(input), ok: true }];
      const todos = readTodos(input);
      if (todos) commands.push({ kind: "todos", todos });
      await send(commands);
      return context(event, (await news(server, session, true)).text);
    }
    case "PostToolUseFailure":
      await send([{ kind: "tool-finish", call: callId(input), ok: false }]);
      return QUIET;
    case "TaskCreated":
      await send([
        {
          kind: "task-created",
          id: str(input.task_id) ?? "",
          text: clip(str(input.task_subject) ?? "", LIMITS.label),
        },
      ]);
      return QUIET;
    case "TaskCompleted":
      await send([{ kind: "task-completed", id: str(input.task_id) ?? "" }]);
      return QUIET;
    case "Notification":
      await send([{ kind: "notify", message: clip(str(input.message) ?? "", LIMITS.note) }]);
      return QUIET;
    case "Stop":
    case "StopFailure":
      return endTurn(server, session, event, input, send);
    case "SessionEnd":
      forget(env, session);
      await send([{ kind: "session-end" }]);
      return QUIET;
    default:
      return QUIET;
  }
}

/**
 * Where the session's workspace is looked for (T546). The hook's `cwd` follows a `cd` to another repository,
 * where there may be no workspace, or another's: the end of a tool and of the turn went nowhere, and the session
 * stayed "thinking", then "silent". The folder Claude Code started in does not move (measured: after a `cd`,
 * `CLAUDE_PROJECT_DIR` stays put while `cwd` follows). A session keeps that one workspace, even in another it
 * goes into, so that no turn is cut in two; one started outside any workspace finds the one it goes into.
 */
export function sessionDir(env: Record<string, string | undefined>, cwd: string): string {
  // The root itself: the companion's lookup, next, stops at its first step.
  const project = env.CLAUDE_PROJECT_DIR;
  return (project && findRoot(project)) || cwd;
}

/**
 * True for `claude -p` and other sessions nobody sits in front of. Such a session
 * waits for its background hooks before exiting, so parking one would hang it.
 * Observed in Claude Code 2.1.326; the variable is not documented.
 */
function unattended(env: Record<string, string | undefined>): boolean {
  return env.CLAUDE_CODE_SESSION_ATTENDED === "0" || env.CLAUDE_CODE_ENTRYPOINT === "sdk-cli";
}

/** The wake parked beside a hook, its steps written to hooks.log; never for a session nobody sits at. */
function parkWake(
  env: Record<string, string | undefined>,
  event: string | undefined,
  server: Server,
  session: string,
  relocate: () => Promise<Server | undefined>,
): Promise<HookResult> | HookResult {
  if (unattended(env)) return QUIET;
  const note = (said: string): void => logHook(env, { event: `${event} rewake`, session, said });
  return rewakeOnTurn(server, session, relocate, note);
}

/**
 * Parks until the human hands over the turn, then wakes the agent with what
 * changed. With no page open too: another session may hand over, and a page
 * asleep with the machine may come back (T568).
 */
async function rewakeOnTurn(
  server: Server,
  session: string,
  relocate: () => Promise<Server | undefined>,
  note: (said: string) => void,
): Promise<HookResult> {
  note("waits");
  const onLost = (): void => note("lost the companion");
  const waited = await listen(server, session, REWAKE_WAIT_MS, {
    relocate,
    onLost,
    retryFirst: true,
  });
  // What came of it, the hand-over's words left out (T568).
  note(waited.outcome === "passed" && waited.text === "" ? "passed, nothing to tell" : waited.outcome);
  // Never woken for nothing: an empty turn costs Claude a turn, and can wake it again and again (T387).
  if (waited.outcome !== "passed" || waited.text === "") return QUIET;
  return { exitCode: 2, stderr: frameChanges(waited.text) };
}

interface News {
  text: string;
  writing?: string;
}

function news(server: Server, session: string, onlyWhenPassed: boolean): Promise<News> {
  const when = onlyWhenPassed ? "&when=passed" : "";
  return get<News>(
    server,
    `/api/changes?session=${encodeURIComponent(session)}&ack=1${when}`,
    HOOK_TIMEOUT_MS,
  );
}

/** A prompt tells where the human writes; a tool's answer does not repeat it at every step (T449). */
const joined = (found: News): string => [found.text, found.writing].filter(Boolean).join("\n");

/** The human's changes, framed, after a lead line when there is one; nothing at all when both are empty. */
function context(event: string, text: string, lead = ""): HookResult {
  const framed = text === "" ? "" : frameChanges(text, lead.length);
  return said(undefined, event, [lead, framed].filter((part) => part !== "").join("\n"));
}

/**
 * What a hook gives back: a line for the user, Claude Code's `systemMessage`, and some text for Claude's context.
 * Nothing at all when both are empty.
 */
function said(toUser: string | undefined, event?: string, toClaude = ""): HookResult {
  if (!toUser && !toClaude) return QUIET;
  const output = {
    ...(toUser ? { systemMessage: toUser } : {}),
    ...(event && toClaude
      ? { hookSpecificOutput: { hookEventName: event, additionalContext: toClaude } }
      : {}),
  };
  return { exitCode: 0, stdout: JSON.stringify(output) };
}

/**
 * One line: where this project's companion is, and how a reply links what it
 * cites. Said at a session's start, a resume's and a compaction's, then at a
 * prompt only as promptLead allows (T572).
 */
export function reminder(url: string, links: Links): string {
  const card = linkOf(links, "BOARD", "E1");
  return `Sideco runs at ${url}. When a reply cites a board or one of its cards, link it: [E1](${url}/${card}), [BOARD](${url}/${linkOf(links, "BOARD")}).`;
}

/** A prompt in this many says the line again whatever was kept: a turn rewound, or a hook cut short, may lose it. */
const REMIND_EVERY = 20;

/**
 * The line a prompt leads with (T572): where the companion is, when the session was not told it yet, when it
 * changed, when the human's changes come to be linked, or every REMIND_EVERY prompts; else none. The line is 245
 * characters, and at each prompt it was said some 4 000 times in three weeks (R7).
 */
function promptLead(
  env: Record<string, string | undefined>,
  session: string,
  line: string,
  text: string,
): string {
  const kept = reminded(env, session);
  const due = text !== "" || kept?.line !== line || kept.since + 1 >= REMIND_EVERY;
  remind(env, session, line, due ? 0 : (kept?.since ?? 0) + 1);
  return due ? line : "";
}

/** Where a session's line is kept, under Sideco's home: read and written by the hook alone. */
function remindedAt(env: Record<string, string | undefined>, session: string): string {
  return join(homeDir({ ...process.env, ...env }), "reminded", session.replace(/[^\w-]/g, "_"));
}

/** The line last said to the session, and the prompts since; none kept, it is told again. */
function reminded(
  env: Record<string, string | undefined>,
  session: string,
): { line: string; since: number } | undefined {
  try {
    const [since = "", ...line] = readFileSync(remindedAt(env, session), "utf8").split("\n");
    return { line: line.join("\n"), since: Number(since) || 0 };
  } catch {
    return undefined;
  }
}

/** Says the session was told `line`, `since` prompts ago. Anything amiss, and it is told again: never a failure. */
function remind(env: Record<string, string | undefined>, session: string, line: string, since: number): void {
  try {
    const path = remindedAt(env, session);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${since}\n${line}`);
  } catch {
    // Told again at the next prompt.
  }
}

/** The session is told the line again: at its start, or gone at its end. */
function forget(env: Record<string, string | undefined>, session: string): void {
  try {
    rmSync(remindedAt(env, session), { force: true });
  } catch {
    // Kept: told at the latest REMIND_EVERY prompts on.
  }
}

/** What the user reads under Claude Code's banner the first time Sideco starts with a session (T529). */
export const GREETING =
  'Sideco is installed. Ask Claude to model something on its board, for instance "let\'s model the checkout flow on the Sideco board". Guide: https://sideco.dev/docs/';

/**
 * The greeting, at a session's start but not by its parked wake, the first time only: a mark under Sideco's home says it was given. A session nobody sits in front of
 * never takes it. Anything amiss, and no greeting: a hook never gets in the way.
 */
function greeting(
  event: string | undefined,
  rewake: boolean,
  env: Record<string, string | undefined>,
): string | undefined {
  if (event !== "SessionStart" || rewake || unattended(env)) return undefined;
  try {
    const home = homeDir({ ...process.env, ...env });
    mkdirSync(home, { recursive: true });
    // Made only if absent: of two sessions starting together, one greets.
    writeFileSync(join(home, "welcomed"), `${new Date().toISOString()}\n`, { flag: "wx" });
    return GREETING;
  } catch {
    return undefined;
  }
}

/** The session's id for later `sideco` calls, and the launcher on PATH, so the agent can type `sideco`. */
function exportSession(env: Record<string, string | undefined>, session: string): void {
  if (env.CLAUDE_ENV_FILE)
    appendFileSync(
      env.CLAUDE_ENV_FILE,
      `export SIDECO_SESSION=${shellQuote(session)}\nexport PATH=${shellQuote(BIN_DIR)}:"$PATH"\n`,
    );
}

async function welcome(server: Server): Promise<string> {
  const ws = await get<{ boards: { id: string; title: string; format: string }[] }>(
    server,
    "/api/workspace",
    HOOK_TIMEOUT_MS,
  );
  const boards = ws.boards.map((b) => `${b.id} (${b.format})`).join(", ") || "none yet";
  const { watching } = await get<{ watching: number }>(server, "/health", HOOK_TIMEOUT_MS);
  const page =
    watching > 0
      ? "The user has the page open."
      : "The page is not open: run `sideco open` before you model with the user.";
  return `Sideco, the visual companion, is running for this project at ${server.url}. Boards: ${boards}. ${page} Use the \`sideco\` CLI to model with the user there (see the sideco skill).`;
}

/**
 * A turn's end. One an API error cut, as a machine going to sleep does, fires StopFailure, not Stop:
 * it ends the turn too, with no words of Claude's to keep, and its own wake is parked (T568).
 */
async function endTurn(
  server: Server,
  session: string,
  event: string,
  input: Input,
  send: (commands: WireCommand[]) => Promise<unknown>,
): Promise<HookResult> {
  const reply = event === "Stop" ? (str(input.last_assistant_message) ?? "") : "";
  await send([turnEnd(reply)]);
  if (reply) await capture(server, session, reply);
  return QUIET;
}

/** The end of a turn, with Claude's last words when it said any (T377): clipped, never refused. */
function turnEnd(reply: string): WireCommand {
  const said = reply.trim();
  return said ? { kind: "turn-end", reply: clip(said, LIMITS.prompt) } : { kind: "turn-end" };
}

async function capture(server: Server, session: string, reply: string): Promise<void> {
  for (const diagram of captureDiagrams(reply)) {
    const title = `Capture · ${diagram.nodes[0]?.label ?? "diagramme"}`.slice(0, LIMITS.title);
    try {
      await post(server, "agent", session, captureCommands(diagram, title), HOOK_TIMEOUT_MS);
    } catch {
      // Already captured: the board id is the diagram's hash.
    }
  }
}

/** One line that tells a tool call apart from its neighbours, without its output. */
export function summarize(input: Input, cwd: string): string {
  const args = (
    typeof input.tool_input === "object" && input.tool_input !== null ? input.tool_input : {}
  ) as Input;
  const path = str(args.file_path) ?? str(args.notebook_path) ?? str(args.path);
  const where = path !== undefined ? relative(cwd, path) || path : undefined;
  const pattern = str(args.pattern);
  const text =
    (pattern !== undefined ? (where ? `${pattern} in ${where}` : pattern) : where) ??
    str(args.command) ??
    str(args.description) ??
    str(args.query) ??
    str(args.url) ??
    str(args.skill) ??
    "";
  return clip(text.split("\n")[0] ?? "", LIMITS.summary);
}

function readTodos(input: Input): unknown[] | undefined {
  if (toolName(input) !== "TodoWrite") return undefined;
  const todos = (input.tool_input as { todos?: unknown } | undefined)?.todos;
  if (!Array.isArray(todos)) return undefined;
  const statuses = new Set(["pending", "in_progress", "completed"]);
  return todos.flatMap((raw) => {
    const todo = (typeof raw === "object" && raw !== null ? raw : {}) as Input;
    const text = str(todo.content);
    const status = str(todo.status);
    return text && status && statuses.has(status) ? [{ text: clip(text, LIMITS.label), status }] : [];
  });
}

function toolName(input: Input): string {
  return clip(str(input.tool_name) ?? "tool", 100);
}

function callId(input: Input): string {
  return clip(str(input.tool_use_id) ?? "call", 200);
}

/** The session takes the name Claude Code gives it; unchanged, the hub records nothing. */
function named(input: Input): WireCommand[] {
  const title = sessionTitle(str(input.transcript_path));
  return title ? [{ kind: "name-session", name: clip(title, LIMITS.sessionName) }] : [];
}

function str(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function clip(text: string, max: number): string {
  const trimmed = text.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

/** Whatever arrives on stdin, a hook exits 0 unless it means to wake the agent. */
/** `sideco hook [--rewake]`: its words read in one place, whichever entry runs it (T571). */
export const hookCommand = (rest: readonly string[]): Promise<number> =>
  hookFromStdin(rest.includes("--rewake"));

export async function hookFromStdin(rewake: boolean): Promise<number> {
  sendAsHook();
  let input: unknown;
  try {
    input = JSON.parse(await Bun.stdin.text());
  } catch {
    return 0;
  }
  if (typeof input !== "object" || input === null) return 0;
  const result = await runHook(input as Record<string, unknown>, process.env, rewake);
  if (result.stdout) console.log(result.stdout);
  if (result.stderr) console.error(result.stderr);
  return result.exitCode;
}
