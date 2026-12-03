/**
 * `sideco mcp`: the stdio relay an MCP client starts (ADR 0001, D2). It passes each
 * JSON-RPC line to the companion's /w/<id>/mcp and writes back the answer, adding what
 * a stdio client cannot say: the project, and the session.
 *
 * The project is the client's first root when it offers roots, else CLAUDE_PROJECT_DIR,
 * else the directory it was started in. The session is SIDECO_SESSION or
 * CLAUDE_CODE_SESSION_ID, else one of the relay's own; agy names its own on each call,
 * which the companion prefers (D6). A companion that went away is started again.
 */
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { answerTo, SESSION_HEADER } from "../server/start.ts";
import { ensureServer, findRoot, initRoot, type Server } from "./client.ts";

/** Finds, or starts, the companion of the project in `dir`. */
export type Reach = (dir: string) => Promise<Server>;

interface Relay {
  env: Record<string, string | undefined>;
  cwd: string;
  reach: Reach;
  write: (line: string) => void;
}

type Message = { id?: unknown; method?: unknown; params?: Record<string, unknown>; result?: unknown };

const ROOTS_ID = "sideco-roots";

/** Relays every line of `input` until it ends. */
export async function relay(input: AsyncIterable<string>, io: Relay): Promise<void> {
  const relaying = new Relaying(io);
  for await (const line of input) if (line.trim() !== "") await relaying.take(line);
}

/** One relay's state: the project it speaks for, its companion, and whether the client offers roots. */
class Relaying {
  private readonly session: string;
  private dir: string;
  private server: Server | undefined;
  private offersRoots = false;

  constructor(private readonly io: Relay) {
    const { env, cwd } = io;
    this.session = env.SIDECO_SESSION || env.CLAUDE_CODE_SESSION_ID || `mcp-${randomUUID().slice(0, 8)}`;
    this.dir = env.CLAUDE_PROJECT_DIR || cwd;
  }

  async take(line: string): Promise<void> {
    const message = parse(line);
    if (message === undefined) {
      this.io.write(
        JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }),
      );
      return;
    }
    // The client's answer to the relay's own question: its roots name the project.
    if (message.id === ROOTS_ID && message.method === undefined) return this.rooted(message.result);
    if (message.method === "initialize") this.offersRoots = Boolean(capabilities(message).roots);
    // Only a tool call needs the project: the rest is answered here, by the companion's own code, so
    // nothing is opened or created before the client's roots have named the project.
    const answer =
      message.method === "tools/call" ? await this.called(message.id, line) : await answerTo(message);
    if (answer !== "") this.io.write(answer);
    if (message.method === "notifications/initialized" && this.offersRoots)
      this.io.write(JSON.stringify({ jsonrpc: "2.0", id: ROOTS_ID, method: "roots/list" }));
  }

  private rooted(result: unknown): void {
    const root = firstRoot(result);
    if (root === undefined || root === this.dir) return;
    this.dir = root;
    this.server = undefined;
  }

  /** A tool call's answer; one the companion began and never finished is said, not sent again. */
  private async called(id: unknown, line: string): Promise<string> {
    try {
      return await this.forward(line);
    } catch {
      const message =
        "the companion's answer was cut: the call may have run; read the board before trying again";
      return JSON.stringify({ jsonrpc: "2.0", id: id ?? null, error: { code: -32603, message } });
    }
  }

  /**
   * Sends a line to the companion. One that could not be reached is reached again, and the line sent
   * again; once one answered, never: the call may have run.
   */
  private async forward(line: string): Promise<string> {
    this.server ??= await this.io.reach(this.dir);
    const response = await send(this.server, line, this.session).catch(async () => {
      this.server = await this.io.reach(this.dir);
      return send(this.server, line, this.session);
    });
    return (await response.text()).trim();
  }
}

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
  await relay(lines(Bun.stdin.stream()), {
    env: process.env,
    cwd: process.cwd(),
    reach: (dir) => ensureServer(initRoot(findRoot(dir) ?? dir)),
    write: (line) => process.stdout.write(`${line}\n`),
  });
  return 0;
}

/** Stdin as lines, as a stdio MCP client writes them: one JSON-RPC message each. */
export async function* lines(stream: ReadableStream<Uint8Array>): AsyncIterable<string> {
  const decoder = new TextDecoder();
  const reader = stream.getReader();
  let buffer = "";
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    buffer += decoder.decode(read.value, { stream: true });
    let end = buffer.indexOf("\n");
    while (end !== -1) {
      yield buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      end = buffer.indexOf("\n");
    }
  }
  if (buffer !== "") yield buffer;
}
