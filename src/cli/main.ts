#!/usr/bin/env bun
/**
 * `sideco`: the companion from the terminal. Reading commands replay the journal
 * from disk and need no server; writing commands go through the running
 * companion, which is started on demand.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type Command, CommandError } from "../domain/commands.ts";
import { describeApplied } from "../domain/describe.ts";
import { describeBoard, describeBoards, describeCard } from "../domain/digest.ts";
import { filesAt } from "../domain/files-at.ts";
import { byLayout, FORMATS } from "../domain/formats.ts";
import { asLocale, DEFAULT_LOCALE, LOCALES, type Locale } from "../domain/i18n.ts";
import { describeFind, describeLabels, describeSessions } from "../domain/project-digest.ts";
import { latestSession, NO_SESSION } from "../domain/sessions.ts";
import type { Board, Workspace } from "../domain/workspace.ts";
import { dataDir, readJournal, readWorkspace } from "../server/start.ts";
import { VERSION } from "../version.ts";
import { addressOf, warnIfOld } from "./address.ts";
import { archive } from "./archive.ts";
import { type Args, BOARD_VERBS, boardAction, parseArgs, parseBatch, UsageError } from "./argv.ts";
import { makingBoard } from "./board-from.ts";
import { openBrowser } from "./browser.ts";
import { chooseBoard, defaultBoard, named } from "./choose.ts";
import {
  ClientError,
  ensureServer,
  findRoot,
  findServer,
  get,
  initRoot,
  post,
  Refused,
  type Server,
  showPage,
} from "./client.ts";
import { data } from "./data.ts";
import { exportOne, publish } from "./export.ts";
import { HELP } from "./help.ts";
import { hookFromStdin } from "./hook.ts";
import { importModel } from "./import-model.ts";
import { mcpFromStdin } from "./mcp.ts";
import { movingMany } from "./move-many.ts";
import { outcome } from "./outcome.ts";
import { relabel } from "./relabel.ts";
import { renumberAll } from "./renumber-all.ts";
import { resetFrom } from "./reset.ts";
import { serveForeground } from "./serve.ts";
import { readSetting } from "./setting.ts";
import { agyHint, setup } from "./setup.ts";
import { share } from "./share.ts";
import { statusText, watchers } from "./status.ts";
import { statusline } from "./statusline.ts";
import { closeProject, stopServer } from "./stop.ts";
import { takeBack } from "./take-back.ts";
import { fromTemplate, readTemplate, TEMPLATE_MS } from "./template.ts";
import { usage } from "./usage.ts";
import { waitForTurn } from "./wait.ts";

/** Every verb that is not a board command; with `BOARD_VERBS`, the whole CLI. */
export const CLI_VERBS: ReadonlySet<string> = new Set([
  "help",
  "hook",
  "mcp",
  "statusline",
  "setup",
  "usage",
  "init",
  "data",
  "serve",
  "stop",
  "close",
  "share",
  "reset",
  "formats",
  "open",
  "url",
  "status",
  "sessions",
  "labels",
  "relabel",
  "archive",
  "find",
  "boards",
  "show",
  "export",
  "publish",
  "changes",
  "follow",
  "unfollow",
  "wait",
  "apply",
  "import",
]);

/** Reading a board is following it. Said to the companion if one runs; never a reason for `show` to fail. */
async function followQuietly(root: string, session: string | undefined, board: string): Promise<void> {
  if (!session) return;
  try {
    const server = await findServer(root);
    if (server) await post(server, "agent", session, [{ kind: "follow", boards: [board] }]);
  } catch {
    // The board was shown: that is what was asked.
  }
}

export async function main(argv: string[]): Promise<number> {
  const [verb = "help", ...rest] = argv;
  try {
    return await run(verb, rest);
  } catch (error) {
    // A command the domain refuses, read on this side (archive's boards, T522), is said like the others.
    if (refusedHere(error)) {
      console.error(`sideco: ${error.message}`);
      return 1;
    }
    if (isSystemError(error)) {
      console.error(`sideco: ${error.message}`);
      return 1;
    }
    throw error;
  }
}

/** What the command line says in one line: a usage, the companion's or the domain's refusal. */
const refusedHere = (error: unknown): error is Error =>
  error instanceof UsageError ||
  error instanceof ClientError ||
  error instanceof Refused ||
  error instanceof CommandError;

/** A refusal by the operating system (a missing directory, a read-only file): the user's to fix, not a bug. */
function isSystemError(error: unknown): error is Error {
  return error instanceof Error && typeof (error as { syscall?: unknown }).syscall === "string";
}

async function run(verb: string, rest: string[]): Promise<number> {
  if (verb === "--version" || verb === "version") {
    console.log(VERSION);
    return 0;
  }
  if (verb === "hook") return hookFromStdin(rest.includes("--rewake"));
  if (verb === "mcp") return mcpFromStdin();
  if (verb === "statusline") return statusline(rest.includes("--install"));
  if (verb === "setup") return setup(rest, process.cwd());
  if (verb === "usage") return usage(rest);
  const args = parseArgs(rest);
  const cwd = process.cwd();

  switch (verb) {
    case "help":
    case "--help":
    case "-h":
      console.log(HELP);
      return 0;
    case "init": {
      // A template is read before anything is written: a wrong folder leaves no workspace and no companion.
      if (args.flags.has("template")) readTemplate(args.flags.get("template") ?? "");
      const root = initRoot(findRoot(cwd) ?? cwd);
      console.log(`workspace ready: ${dataDir(root)}`);
      // With a template, its boards are made on the companion, below.
      if (!args.flags.has("template")) return 0;
      break;
    }
    case "serve":
      return serveForeground(resolve(args.flags.get("root") ?? findRoot(cwd) ?? cwd), args, language(args));
    case "formats":
      console.log(formatsText());
      return 0;
    case "data":
      console.log(await data(args, cwd));
      return 0;
  }

  const root = verb === "open" ? initRoot(findRoot(cwd) ?? cwd) : findRoot(cwd);
  if (!root) throw new UsageError("no Sideco workspace here or above; run `sideco init` or `sideco open`");
  const read = (): Workspace => readWorkspace(root);

  switch (verb) {
    case "url": {
      const server = await ensureServer(root);
      const { board, card } = args.positional[0] === undefined ? {} : named(read(), args);
      console.log(board ? addressOf(server.url, board, card, server.links) : server.url);
      warnIfOld(server);
      return 0;
    }
    case "open": {
      const restarted = !(await findServer(root)) && read().seq > 0;
      const server = await ensureServer(root);
      console.log(server.url);
      const hint = agyHint(root);
      if (hint) console.error(hint);
      // Safe to repeat, so an agent can run it before modelling: a page already open is left alone.
      if (await watched(server, restarted ? pageReturnMs() : 0)) {
        console.log("already open in the browser");
        return 0;
      }
      // This shell first; failing that the companion, which the plugin starts outside any sandbox.
      if (!((await openBrowser(server.url)) || (await showPage(server))))
        throw new ClientError(
          "could not open the browser, from this shell or from the companion (a sandbox blocks it, or no browser is set). Run `sideco open` outside the sandbox, or give the user the address above.",
        );
      console.log("opened in the browser");
      return 0;
    }
    case "stop":
    case "close": {
      const stopped = await (verb === "stop" ? stopServer : closeProject)(root);
      console.log(
        stopped
          ? `${verb === "stop" ? "stopped the companion" : "closed"} at ${stopped}`
          : "no companion is running for this workspace",
      );
      return 0;
    }
    case "share":
      console.log(await share(await ensureServer(root), root, args));
      return 0;
    // The demo's seed, by infra's timer (T498): the file is read here, the companion applies it whole.
    case "reset":
      console.log(await resetFrom(await ensureServer(root), args.positional[0], args.flags.get("as")));
      return 0;
    case "status":
      console.log(await statusText(root, readJournal(root)));
      return 0;
    case "boards":
      console.log(describeBoards(read()));
      return 0;
    case "labels":
      console.log(describeLabels(read(), args.positional[0]));
      return 0;
    case "find": {
      if (args.positional.length === 0)
        throw new UsageError("find needs a word to look for: sideco find WORDS");
      const ws = read();
      const only = args.flags.get("board");
      console.log(
        describeFind(
          ws,
          args.positional.join(" "),
          only === undefined ? undefined : chooseBoard(ws, only).id,
        ),
      );
      return 0;
    }
    case "sessions":
      console.log(describeSessions(read(), sessionGiven(args), Date.now()));
      return 0;
    case "show": {
      const { board, card } = named(read(), args);
      const server = card ? await findServer(root) : undefined;
      // An image a detail cites, by the path Claude reads it at (T345).
      const [head, ...rest] = filesAt(shown(read(), board, card, args), dataDir(root)).split("\n");
      console.log(
        [head, ...(server ? [`  ${addressOf(server.url, board, card, server.links)}`] : []), ...rest].join(
          "\n",
        ),
      );
      warnIfOld(server);
      await followQuietly(root, sessionGiven(args), board.id);
      return 0;
    }
    case "export":
      return exportOne(root, read(), args, language(args));
    case "publish":
      return publish(root, read(), args, language(args));
  }

  const server = await ensureServer(root);
  const actor = args.flags.get("as") ?? setting("SIDECO_ACTOR") ?? "agent";
  const session = sessionGiven(args) ?? latestSession(read())?.id;

  switch (verb) {
    case "changes": {
      const found = await get<{ text: string; writing?: string }>(
        server,
        `/api/changes?session=${encodeURIComponent(session ?? NO_SESSION)}&ack=1`,
      );
      // Where the human writes, after the news: it is said each time it is asked (T449).
      const said = [found.text, found.writing].filter(Boolean).join("\n");
      console.log(said || "no change from the human since you last asked");
      return 0;
    }
    case "wait": {
      const seconds = Number(args.flags.get("timeout") ?? 540);
      console.log(await waitForTurn(root, server, session ?? NO_SESSION, seconds));
      return 0;
    }
    case "follow":
    case "unfollow": {
      if (args.positional.length === 0) throw new UsageError(`usage: sideco ${verb} BOARD…`);
      if (!session) throw new UsageError(`\`${verb}\` is said by a session: none is known here`);
      await post(server, actor, session, [{ kind: verb, boards: args.positional }]);
      const boards = args.positional.join(", ");
      console.log(verb === "follow" ? `following ${boards}` : `no longer following ${boards}`);
      return 0;
    }
    case "apply": {
      const file = args.positional[0];
      const text = file ? readFileSync(file, "utf8") : await Bun.stdin.text();
      const commands = parseBatch(text, defaultBoard(read(), args, false));
      if (commands.length === 0) throw new UsageError("nothing to apply");
      const done = await post(server, actor, session, commands);
      console.log(describeApplied(commands.length, done.seq, done.minted));
      return 0;
    }
    case "import":
      console.log(await importModel(args, read(), (commands) => post(server, actor, session, commands)));
      return 0;
    case "init":
      console.log(
        await fromTemplate(
          args.flags.get("template") ?? "",
          read(),
          actor,
          (commands) => post(server, actor, session, commands, TEMPLATE_MS, true),
          server.url,
        ),
      );
      return 0;
  }

  if (verb === "renumber" && args.flags.has("all")) {
    const send = (commands: Command[]) => post(server, actor, session, commands);
    console.log(await renumberAll(read(), args.flags.has("dry-run"), send));
    return 0;
  }
  if (verb === "archive") {
    const send = (commands: Command[]) => post(server, actor, session, commands);
    const board = defaultBoard(read(), args, true);
    console.log(await archive(read(), board, args.flags.get("to"), args.flags.has("dry-run"), send));
    return 0;
  }
  const together = (commands: Command[]) => post(server, actor, session, commands, 5000, true);
  const made =
    (await makingBoard(verb, args, read, together)) ??
    (await movingMany(verb, args, () => defaultBoard(read(), args, true), together));
  if (made !== undefined) {
    console.log(made);
    return 0;
  }
  if (verb === "relabel") {
    const send = (commands: Command[]) => post(server, actor, session, commands, 5000, true);
    console.log(await relabel(read(), args.positional, send));
    return 0;
  }
  if (!BOARD_VERBS.has(verb)) throw new UsageError(`unknown command "${verb}" (try \`sideco help\`)`);
  // `board new` and `board rm` name their board themselves; `session name` and `colour` are on none: no default applies.
  const action = boardAction(
    [verb, ...rest.filter((_token, i) => !isGlobalFlag(rest, i))],
    BOARDLESS.has(verb) ? undefined : defaultBoard(read(), args, true),
  );
  const { kind, board } = action.command;
  if ((kind === "undo" || kind === "redo") && typeof board === "string")
    return takeBack({ kind, board }, read(), actor, args.flags.has("dry-run"), (command) =>
      post(server, actor, session, [command]),
    );
  // The board a copy or a move leaves, as it is before: what stays behind is read there.
  const before = kind === "copy" || kind === "transfer" ? read() : undefined;
  const done = await post(server, actor, session, [action.command]);
  console.log(outcome(action, done, server, before));
  return 0;
}

/** The verbs sent as a board's are, that are of no board, or name theirs themselves. */
const BOARDLESS: ReadonlySet<string> = new Set(["board", "session", "colour"]);

const setting = (name: string): string | undefined => readSetting(name, process.env);

/** The session a command speaks for: the one named, else the one the shell says. */
const sessionGiven = (args: Args) => args.flags.get("session") ?? setting("SIDECO_SESSION");

/**
 * The language of what a human will read (an export, the page a companion
 * opens in): `--lang`, else `$SIDECO_LANG`, else English. What the agent reads
 * on this terminal stays English.
 */
function language(args: Args): Locale {
  const asked = args.flags.get("lang");
  if (asked === undefined) return asLocale(setting("SIDECO_LANG")) ?? DEFAULT_LOCALE;
  const locale = asLocale(asked);
  if (!locale) throw new UsageError(`--lang is one of: ${LOCALES.join(", ")}`);
  return locale;
}

const GLOBAL_FLAGS = new Set(["--as", "--session"]);

/** True for `--as`/`--session` and their values, which are not part of the command itself. */
/** A board as text: all of it, the part the flags name, or one card. */
function shown(ws: Workspace, board: Board, card: string | undefined, args: Args): string {
  const col = args.flags.get("col");
  if (col !== undefined && !/^\d+$/.test(col))
    throw new UsageError(`--col takes a whole number, got "${col}"`);
  try {
    if (card) return describeCard(board, card, ws);
    return describeBoard(board, {
      lane: args.flags.get("lane"),
      col: col === undefined ? undefined : Number(col),
      brief: args.flags.has("brief"),
      notes: args.flags.has("notes"),
    });
  } catch (error) {
    if (error instanceof CommandError) throw new UsageError(error.message);
    throw error;
  }
}

function isGlobalFlag(tokens: string[], index: number): boolean {
  return GLOBAL_FLAGS.has(tokens[index] ?? "") || GLOBAL_FLAGS.has(tokens[index - 1] ?? "");
}

/**
 * How long a page left open takes to find a companion that was started again:
 * the browser retries its stream a few seconds after losing it.
 */
const PAGE_RETURN_MS = 8000;

function pageReturnMs(): number {
  const asked = Number(process.env.SIDECO_PAGE_RETURN_MS);
  return Number.isFinite(asked) && asked >= 0 && process.env.SIDECO_PAGE_RETURN_MS ? asked : PAGE_RETURN_MS;
}

/** Whether a page shows the board, looking again for up to `withinMs`: time for one left open to come back. */
async function watched(server: Server, withinMs: number): Promise<boolean> {
  const until = Date.now() + withinMs;
  for (;;) {
    if ((await watchers(server)) > 0) return true;
    if (Date.now() >= until) return false;
    await Bun.sleep(200);
  }
}

function formatsText(): string {
  return FORMATS.map((f) => {
    const place = byLayout(f.layout, {
      timeline: () => "place with --col N",
      columns: () => `place with --lane ${f.lanes.map((l) => l.id).join("|")}`,
      graph: () => "placed by their links (--from ID)",
      sequence: () => 'participants side by side; a message: link SENDER RECEIVER "name"',
    });
    // A lane is spelled out only when its name does not say what it stands for.
    const lanes = f.lanes.flatMap((l) =>
      l.hint ? [`    ${l.id.padEnd(10)} ${l.label.en}: ${l.hint.en}`] : [],
    );
    const types = f.types.map((t) => `    ${t.id.padEnd(10)} ${t.prefix}  ${t.hint.en}`);
    return [`${f.id} — ${f.name.en}: ${f.purpose.en}`, `  ${place}`, ...lanes, ...types].join("\n");
  }).join("\n\n");
}

if (import.meta.main) process.exit(await main(process.argv.slice(2)));
