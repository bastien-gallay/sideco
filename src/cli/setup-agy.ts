/**
 * `sideco setup agy`: let agy (Antigravity) use the board of this project.
 *
 * agy reads its MCP servers from the project's .agents/mcp_config.json and its skills
 * from .agents/skills/ (ADR 0001, T349). The command declares the relay `sideco mcp`
 * there, beside the user's own servers, and links the skill. It never replaces what
 * the user put there: a file it cannot read, a skill folder of their own, stay.
 */
import { lstatSync, mkdirSync, readlinkSync, symlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { isBinary, ownBin } from "../self.ts";
import { UsageError } from "./args.ts";
import { findRoot } from "./client.ts";
import { declareSideco, declaresSideco, planMcpJson } from "./mcp-json.ts";

const CONFIG = join(".agents", "mcp_config.json");
const SKILL_LINK = join(".agents", "skills", "sideco");

/** The planner of `.agents/mcp_config.json`, under its former name. */
export const planAgyConfig = planMcpJson;

/** agy on this machine: $SIDECO_AGY when set (empty: none), else the PATH. */
function agyOnPath(name: string): string | null | undefined {
  const set = process.env.SIDECO_AGY;
  return set === undefined ? Bun.which(name) : set || undefined;
}

/** The line `sideco open` adds when agy is installed and the project does not declare Sideco to it. */
export function agyHint(
  root: string,
  which: (name: string) => string | null | undefined = agyOnPath,
): string | undefined {
  if (!which("agy") || declaresSideco(root, CONFIG)) return undefined;
  return "agy is installed: `sideco setup agy` lets it use this board too";
}

function linkSkill(root: string, target: string): string {
  const link = join(root, SKILL_LINK);
  const there = lstatSync(link, { throwIfNoEntry: false });
  if (there?.isSymbolicLink() && readlinkSync(link) === target)
    return `${SKILL_LINK} already links the skill`;
  if (there) return `${SKILL_LINK} is already there, left as it is`;
  mkdirSync(dirname(link), { recursive: true });
  symlinkSync(target, link);
  return `${SKILL_LINK} -> ${target}`;
}

/** Declare Sideco to agy in `root`, for the binary `bin` of the plugin; what it did, one line each. */
export function setupAgy(root: string, bin: string): { code: number; lines: string[] } {
  const config = declareSideco(root, CONFIG, bin);
  const skill = linkSkill(root, join(dirname(dirname(bin)), "skills", "sideco"));
  return { code: config.includes("not a JSON object") ? 1 : 0, lines: [config, skill] };
}

/** `sideco setup agy`, in the project at or above `cwd`: the one agent it knows so far. */
export function setup(rest: string[], cwd: string): number {
  if (rest[0] !== "agy") throw new UsageError("usage: sideco setup agy");
  // agy takes the plugin's skill, which a binary does not carry (T447).
  if (isBinary())
    throw new UsageError("setup agy links the plugin's skill: run it from the plugin, which runs on Bun");
  const said = setupAgy(findRoot(cwd) ?? cwd, ownBin());
  for (const line of said.lines) console.log(line);
  return said.code;
}
