/**
 * A project file of MCP servers in the shape most agents read: a JSON object whose `mcpServers`
 * names each server with its `command` and `args` (agy's .agents/mcp_config.json, T351). Sideco
 * is declared there as the relay `sideco mcp`, beside the user's own servers; a file it cannot
 * read is never replaced.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseObject } from "./statusline-install.ts";

export type ConfigPlan = { kind: "set"; text: string } | { kind: "already" } | { kind: "unreadable" };

/** What to write in such a file, given its text (undefined: no file yet). */
export function planMcpJson(text: string | undefined, bin: string): ConfigPlan {
  const parsed = parseObject(text);
  const servers = parsed?.mcpServers ?? {};
  if (parsed === undefined || typeof servers !== "object" || servers === null || Array.isArray(servers))
    return { kind: "unreadable" };
  const ours = { command: bin, args: ["mcp"] };
  const current = (servers as Record<string, unknown>).sideco;
  if (JSON.stringify(current) === JSON.stringify(ours)) return { kind: "already" };
  const next = { ...parsed, mcpServers: { ...servers, sideco: ours } };
  return { kind: "set", text: `${JSON.stringify(next, null, 2)}\n` };
}

/** Whether the file `file` of `root` declares Sideco. */
export function declaresSideco(root: string, file: string): boolean {
  const path = join(root, file);
  const servers = existsSync(path) ? parseObject(readFileSync(path, "utf8"))?.mcpServers : undefined;
  return typeof servers === "object" && servers !== null && "sideco" in servers;
}

/** Sideco declared in the file `file` of `root`, for the binary `bin`; what was done, in one line. */
export function declareSideco(root: string, file: string, bin: string): string {
  const path = join(root, file);
  const plan = planMcpJson(existsSync(path) ? readFileSync(path, "utf8") : undefined, bin);
  if (plan.kind === "unreadable") return `${file} is not a JSON object with mcpServers: left as it is`;
  if (plan.kind === "already") return `${file} already declares Sideco`;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, plan.text);
  return `${file}: Sideco declared, as \`${bin} mcp\``;
}
