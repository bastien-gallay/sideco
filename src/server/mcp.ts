/**
 * The MCP protocol, served by the companion at /w/<id>/mcp (ADR 0001, D3): JSON-RPC 2.0,
 * one message per POST, written by hand with no dependency. `sideco mcp` relays a
 * client's stdio to it and names its own session in a header.
 *
 * The session is resolved at each tools/call (D6, amended 2026-12-03): agy's
 * conversation id from the call's `_meta`, else the relay's. Every answer ends with
 * what the human changed that this session was not told yet (D7).
 */

import { frameChanges } from "../domain/framed.ts";
import { VERSION } from "../version.ts";
import { heldElsewhere } from "./claims.ts";
import { pageOf, type Site } from "./http.ts";
import { listResources, NoCard, readResource } from "./mcp-resources.ts";
import { type PageAt, runTool, TOOLS } from "./mcp-tools.ts";
import { noteCall } from "./usage-http.ts";

/** How an MCP client reads a board in full, said at the foot of the human's changes. */
const READ_HINT = {
  board: "`sideco_boards` with action show",
  card: "`sideco_boards` with action show and the card",
};

/** The newest version this server speaks, and the older ones it answers in kind. */
export const PROTOCOL = "2025-11-25";
const SPOKEN = new Set([PROTOCOL, "2025-06-18", "2025-03-26", "2024-11-05"]);

/** The header the relay names its session with: CLAUDE_CODE_SESSION_ID, or one of its own. */
export const SESSION_HEADER = "x-sideco-session";
/** The methods only the companion of the project can answer: the relay passes them on (T563). */
export const PROJECT_METHODS = new Set(["tools/call", "resources/list", "resources/read"]);

/** The session agy names on each call: one relay may serve several of its conversations. */
const AGY_CONVERSATION = "antigravity.google/conversation_id";

type Id = string | number | null;
type Params = Record<string, unknown>;

interface Message {
  id?: Id;
  method?: unknown;
  params?: Params;
}

class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

/** Answers one JSON-RPC message; a notification gets 202 and no body. */
export async function mcp(site: Site, request: Request): Promise<Response> {
  let message: unknown;
  try {
    message = await request.json();
  } catch {
    return reply(
      answer(null, { error: { code: -32700, message: "parse error: send one JSON-RPC message" } }),
    );
  }
  // The page this workspace is served at, as the shell's `sideco url` says it (T463).
  const page = pageOf(site, new URL(request.url));
  const said = await answerTo(message, (method, params) =>
    method === "tools/call"
      ? called(site, sessionOf(request, params), params, page)
      : resources(site, method, params),
  );
  return said === "" ? new Response(null, { status: 202 }) : reply(said);
}

/**
 * The answer to one JSON-RPC message, as one line; "" for a notification. `project` answers the
 * methods that need the project: without it, as in the relay before it knows the project, only
 * the methods that need none are answered.
 */
export async function answerTo(
  message: unknown,
  project?: (method: string, params: Params) => Promise<unknown>,
): Promise<string> {
  if (typeof message !== "object" || message === null || Array.isArray(message))
    return answer(null, { error: { code: -32600, message: "invalid request: send one JSON-RPC object" } });
  const { id, method, params = {} } = message as Message;
  if (id === undefined) return "";
  try {
    const result =
      typeof method === "string" && PROJECT_METHODS.has(method) && project
        ? await project(method, params)
        : alone(method, params);
    return answer(id, { result });
  } catch (error) {
    if (error instanceof RpcError || error instanceof NoCard)
      return answer(id, { error: { code: error.code, message: error.message } });
    throw error;
  }
}

/** The methods that need no project: the same answer from the companion and from the relay. */
function alone(method: unknown, params: Params): unknown {
  switch (method) {
    case "initialize":
      return {
        protocolVersion: SPOKEN.has(String(params.protocolVersion)) ? params.protocolVersion : PROTOCOL,
        capabilities: { tools: {}, resources: { listChanged: true } },
        serverInfo: { name: "sideco", version: VERSION },
      };
    case "ping":
      return {};
    case "tools/list":
      return {
        tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
      };
  }
  throw new RpcError(-32601, `method not found: ${String(method)}`);
}

async function called(site: Site, session: string, params: Params, page: PageAt): Promise<unknown> {
  const tool = TOOLS.find((t) => t.name === params.name);
  if (!tool)
    throw new RpcError(-32602, `no tool "${String(params.name)}": ${TOOLS.map((t) => t.name).join(", ")}`);
  // Said as the tool's answer, so the agent reads it as it reads any refusal.
  const refusal = heldElsewhere(site.claim, session);
  if (refusal !== undefined) return { content: [{ type: "text", text: refusal }], isError: true };
  const { hub } = site;
  hub.meet(session, site.root);
  const args = typeof params.arguments === "object" && params.arguments !== null ? params.arguments : {};
  const { text, isError } = await runTool(tool, { hub, session, page }, args as Params);
  noteCall(site.usage, `${tool.name}.${String((args as Params).action)}`, isError === true);
  const told = hub.changesFor(session, true).text;
  return {
    content: [{ type: "text", text: told ? `${text}\n\n${frameChanges(told, 0, READ_HINT)}` : text }],
    isError,
  };
}

/** The cards as resources, as the project's companion holds them now. */
async function resources(site: Site, method: string, params: Params): Promise<unknown> {
  const { hub } = site;
  return method === "resources/list"
    ? listResources(hub.workspace)
    : readResource(hub.workspace, hub.dataDir, params.uri);
}

function sessionOf(request: Request, params: Params): string {
  const meta = params._meta as Params | undefined;
  const conversation = meta?.[AGY_CONVERSATION];
  if (typeof conversation === "string" && conversation !== "") return conversation;
  return request.headers.get(SESSION_HEADER) || "mcp";
}

function answer(id: Id, body: { result: unknown } | { error: { code: number; message: string } }): string {
  return JSON.stringify({ jsonrpc: "2.0", id, ...body });
}

function reply(said: string): Response {
  return new Response(said, {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}
