/**
 * `sideco mcp`: the stdio relay an MCP client starts (ADR 0001, D2). It passes each
 * JSON-RPC line to the companion's /w/<id>/mcp and writes back the answer, adding what
 * a stdio client cannot say: the project, and the session.
 *
 * The project is the client's first root when it offers roots, else CLAUDE_PROJECT_DIR,
 * else the directory it was started in. The session is SIDECO_SESSION or
 * CLAUDE_CODE_SESSION_ID, else one of the relay's own; agy names its own on each call,
 * which the companion prefers (D6). A companion that went away is started again. A session
 * of its own is ended when the client goes, so the companion can stop by itself (T567).
 *
 * A call is sent again only when it cannot have run: the connection was refused, or the
 * tool only reads. One that may have written is never replayed (T350).
 */
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { MADE_UP_SESSION } from "../domain/events.ts";
import { answerTo, PROJECT_METHODS, readsOnly, SESSION_HEADER } from "../server/start.ts";
import { ensureServer, findRoot, initRoot, post, type Server, sendAsHook } from "./client.ts";
import { cut, watchCards } from "./mcp-watch.ts";

/** Finds, or starts, the companion of the project in `dir`. */
export type Reach = (dir: string) => Promise<Server>;

interface Relay {
  env: Record<string, string | undefined>;
  cwd: string;
  reach: Reach;
  write: (line: string) => void;
  /** How long a tool call waits for the client's roots; ROOTS_WAIT_MS unless a test says otherwise. */
  rootsWaitMs?: number;
  /** Aborted when the relay must go with stdin still open: a signal (T567). */
  stop?: AbortSignal;
}

type Message = { id?: unknown; method?: unknown; params?: Record<string, unknown>; result?: unknown };

const ROOTS_ID = "sideco-roots";

const BROKE =
  "the connection to the companion broke before its answer: the call may have run; read the board before trying again";
/** How long a tool call waits for the client to say its roots, before it is refused. */
export const ROOTS_WAIT_MS = 10_000;

/**
 * Relays every line of `input` until it ends. Each line is taken as it comes, not after the one
 * before: a tool call that waits (sideco_turn's wait, 150 s) holds back neither a ping nor the roots.
 */
export async function relay(input: AsyncIterable<string>, io: Relay): Promise<void> {
  const relaying = new Relaying(io);
  const running = new Set<Promise<void>>();
  const reading = (async () => {
    for await (const line of input) {
      if (line.trim() === "") continue;
      const taken = relaying.take(line).finally(() => running.delete(taken));
      running.add(taken);
    }
    await Promise.all(running);
  })();
  // Stopped first, the reading is no longer awaited: a later failure of it must not go unhandled.
  reading.catch(() => undefined);
  try {
    await Promise.race([reading, stopped(io.stop)]);
  } finally {
    await relaying.close();
  }
}

/** Settled when `stop` is aborted; never without one. */
function stopped(stop: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve) => {
    if (stop?.aborted) resolve();
    stop?.addEventListener("abort", () => resolve(), { once: true });
  });
}

const failure = (id: unknown, message: string, code = -32603): string =>
  JSON.stringify({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

/** One relay's state: the project it speaks for, its companion, and the client's roots once it says them. */
class Relaying {
  private readonly session: string;
  /** Whether the session is the relay's own, made up here: no hook ends it, so the relay does (T567). */
  private readonly own: boolean;
  private dir: string;
  private server: Server | undefined;
  /** Settled when the project is known: at once, or when a client that offers roots has said them. */
  private known: Promise<void> = Promise.resolve();
  private settle: (() => void) | undefined;
  /** Set once a wait for the roots ran out: the calls after it are refused at once, not after a wait. */
  private rootless = false;
  /** Stops hearing the cards change, once the client has listed them (T563). */
  private watching: AbortController | undefined;

  constructor(private readonly io: Relay) {
    const { env, cwd } = io;
    const given = env.SIDECO_SESSION || env.CLAUDE_CODE_SESSION_ID;
    this.own = !given;
    this.session = given || `${MADE_UP_SESSION}${randomUUID().slice(0, 8)}`;
    this.dir = env.CLAUDE_PROJECT_DIR || cwd;
  }

  async take(line: string): Promise<void> {
    const message = parse(line);
    if (message === undefined) return this.io.write(failure(null, "parse error", -32700));
    // An answer from the client: the one to the relay's question names the project; no other is asked for.
    if (message.method === undefined)
      return message.id === ROOTS_ID ? this.rooted(message.result) : undefined;
    if (message.method === "initialize" && capabilities(message).roots) this.awaitRoots();
    if (message.method === "notifications/initialized" && this.settle)
      this.io.write(JSON.stringify({ jsonrpc: "2.0", id: ROOTS_ID, method: "roots/list" }));
    // Only a tool call and the cards need the project: the rest is answered here, by the companion's
    // own code, so nothing is opened or created before the client's roots have named the project.
    // Reading the cards, as resources (T563), writes nothing: it may be sent again.
    const reading = message.method !== "tools/call" || readsOnly(message.params?.name, actionOf(message));
    const answer = PROJECT_METHODS.has(String(message.method))
      ? await this.called(message.id, line, reading)
      : await answerTo(message);
    if (answer !== "") this.io.write(answer);
    if (message.method === "resources/list") this.watch();
  }

  /** Once the client has listed the cards, it is told each time that list changes (T563). */
  private watch(): void {
    if (this.watching || !this.server) return;
    this.watching = new AbortController();
    // The companion the relay reaches now: a restarted one may listen on another port.
    void watchCards(() => this.server, this.io.write, this.watching.signal);
  }

  /** The client is gone: stop hearing the cards, and end the relay's own session where it was opened. */
  async close(): Promise<void> {
    this.watching?.abort();
    if (!this.own || !this.server) return;
    await post(this.server, "agent", this.session, [{ kind: "session-end" }]).catch(() => undefined);
  }

  private awaitRoots(): void {
    this.known = new Promise<void>((resolve) => {
      this.settle = resolve;
    });
  }

  private rooted(result: unknown): void {
    const root = firstRoot(result);
    // Roots with no folder in them leave the project to CLAUDE_PROJECT_DIR, else the directory.
    if (root !== undefined && root !== this.dir) [this.dir, this.server] = [root, undefined];
    this.settle?.();
    this.settle = undefined;
  }

  /** A tool call's answer, sent to the companion of the project once the project is known. */
  private async called(id: unknown, line: string, reading: boolean): Promise<string> {
    if (!(await this.projectKnown()))
      return failure(id, "the client offers roots but did not answer roots/list: the project is unknown");
    const response = await this.sent(line, reading);
    if (typeof response === "string") return failure(id, response);
    try {
      return (await response.text()).trim();
    } catch {
      return failure(
        id,
        "the companion's answer was cut: the call may have run; read the board before trying again",
      );
    }
  }

  /** Whether the project is known, waiting a while for the roots of a client that offers them. */
  private async projectKnown(): Promise<boolean> {
    if (!this.settle) return true;
    if (this.rootless) return false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<false>((resolve) => {
      timer = setTimeout(() => resolve(false), this.io.rootsWaitMs ?? ROOTS_WAIT_MS);
    });
    const known = await Promise.race([this.known.then(() => true), late]);
    clearTimeout(timer);
    this.rootless ||= !known;
    return known;
  }

  /** The companion's response to a line, or why there is none; reached again once, when the call cannot have run. */
  private async sent(line: string, reading: boolean): Promise<Response | string> {
    try {
      this.server ??= await this.io.reach(this.dir);
      return await send(this.server, line, this.session).catch(async (error: unknown) => {
        if (!reading && !refused(error)) return BROKE;
        this.server = await this.io.reach(this.dir);
        return send(this.server, line, this.session);
      });
    } catch (error) {
      this.server = undefined;
      return `the companion could not be reached: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
}

/** The action a tools/call names, if it names one. */
function actionOf(message: Message): unknown {
  const args = message.params?.arguments;
  return typeof args === "object" && args !== null ? (args as Record<string, unknown>).action : undefined;
}

/** A connection refused: nothing was sent, so nothing ran. */
const refused = (error: unknown): boolean => (error as { code?: unknown } | null)?.code === "ECONNREFUSED";

function send(server: Server, line: string, session: string): Promise<Response> {
  return server.fetch(`${server.url}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", [SESSION_HEADER]: session },
    body: line,
  });
}

function parse(line: string): Message | undefined {
  try {
    const parsed: unknown = JSON.parse(line);
    return typeof parsed === "object" && parsed !== null ? (parsed as Message) : undefined;
  } catch {
    return undefined;
  }
}

function capabilities(message: Message): Record<string, unknown> {
  const given = message.params?.capabilities;
  return typeof given === "object" && given !== null ? (given as Record<string, unknown>) : {};
}

/** The directory of the first `file://` root a client gave, if it gave one. */
function firstRoot(result: unknown): string | undefined {
  const roots = (result as { roots?: { uri?: unknown }[] } | undefined)?.roots;
  const uri = roots?.find((root) => typeof root.uri === "string" && root.uri.startsWith("file://"))?.uri;
  return typeof uri === "string" ? fileURLToPath(uri) : undefined;
}

/** `sideco mcp`: relays stdin to the companion of the project, as long as the client keeps it open. */
export async function mcpFromStdin(): Promise<number> {
  sendAsHook();
  // A client may end the relay by a signal rather than by closing stdin: it still ends its session.
  const stop = new AbortController();
  for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"] as const) process.once(signal, () => stop.abort());
  await relay(lines(Bun.stdin.stream()), {
    env: process.env,
    cwd: process.cwd(),
    reach: (dir) => ensureServer(initRoot(findRoot(dir) ?? dir)),
    write: (line) => process.stdout.write(`${line}\n`),
    stop: stop.signal,
  });
  return 0;
}

/** Stdin as lines, as a stdio MCP client writes them: one JSON-RPC message each. */
export function lines(stream: ReadableStream<Uint8Array>): AsyncIterable<string> {
  return cut(stream.getReader(), "\n");
}
