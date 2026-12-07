/**
 * `sideco setup cursor` (T564): let Cursor use the board of this project.
 *
 * Cursor reads a project's MCP servers from .cursor/mcp.json, in the `mcpServers` shape agy
 * reads too. The command declares the relay `sideco mcp` there, beside the user's own servers,
 * then says what to do in Cursor. It links no skill: where Cursor reads skills is not settled.
 */
import { join } from "node:path";
import { declareSideco } from "./mcp-json.ts";

const CONFIG = join(".cursor", "mcp.json");

/** What to do in Cursor once the server is declared: it reads the file when it starts. */
const NEXT = "Restart Cursor, or turn the sideco server on in Cursor Settings > MCP";

/** Declare Sideco to Cursor in `root`, for the binary `bin`; what it did, one line each. */
export function setupCursor(root: string, bin: string): { code: number; lines: string[] } {
  const config = declareSideco(root, CONFIG, bin);
  if (config.includes("not a JSON object")) return { code: 1, lines: [config] };
  return { code: 0, lines: [config, NEXT] };
}
