/**
 * `sideco setup agy` (T351): agy reads its MCP servers from the project's .agents/mcp_config.json and
 * its skills from .agents/skills/. The command declares Sideco there, beside what the user has, and
 * links the skill; `sideco open` suggests it when agy is installed and the project lacks it.
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { planMcpJson } from "../../src/cli/mcp-json.ts";
import { agyHint, setupAgy } from "../../src/cli/setup-agy.ts";

const BIN = "/plugins/marketplaces/sideco/bin/sideco";

describe("the MCP declaration", () => {
  test("is written where there was none", () => {
    const plan = planMcpJson(undefined, BIN);
    expect(plan.kind).toBe("set");
    if (plan.kind === "set")
      expect(JSON.parse(plan.text)).toEqual({ mcpServers: { sideco: { command: BIN, args: ["mcp"] } } });
  });

  test("keeps the user's other servers and settings", () => {
    const own = JSON.stringify({ mcpServers: { github: { command: "gh-mcp" } }, other: 1 });
    const plan = planMcpJson(own, BIN);
    if (plan.kind !== "set") throw new Error(plan.kind);
    expect(JSON.parse(plan.text)).toEqual({
      mcpServers: { github: { command: "gh-mcp" }, sideco: { command: BIN, args: ["mcp"] } },
      other: 1,
    });
  });

  test("is left alone when it already says the same", () => {
    const same = JSON.stringify({ mcpServers: { sideco: { command: BIN, args: ["mcp"] } } });
    expect(planMcpJson(same, BIN).kind).toBe("already");
  });

  test("is not touched when the file is not a JSON object", () => {
    expect(planMcpJson("[1, 2", BIN).kind).toBe("unreadable");
    expect(planMcpJson(JSON.stringify({ mcpServers: [] }), BIN).kind).toBe("unreadable");
  });
});

describe("in a project", () => {
  let root: string;
  let plugin: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "sideco-agy-"));
    plugin = mkdtempSync(join(tmpdir(), "sideco-plugin-"));
    mkdirSync(join(plugin, "bin"));
    mkdirSync(join(plugin, "skills", "sideco"), { recursive: true });
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(plugin, { recursive: true, force: true });
  });
  const bin = (): string => join(plugin, "bin", "sideco");

  test("declares the server and links the skill, then says so", () => {
    const said = setupAgy(root, bin());
    const config = JSON.parse(readFileSync(join(root, ".agents", "mcp_config.json"), "utf8"));
    expect(config.mcpServers.sideco).toEqual({ command: bin(), args: ["mcp"] });
    const link = join(root, ".agents", "skills", "sideco");
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(readlinkSync(link)).toBe(join(plugin, "skills", "sideco"));
    expect(said.code).toBe(0);
    expect(said.lines.join("\n")).toContain(".agents/mcp_config.json");
  });

  test("run twice, changes nothing the second time", () => {
    setupAgy(root, bin());
    const again = setupAgy(root, bin());
    expect(again.code).toBe(0);
    expect(again.lines.join("\n")).toContain("already");
  });

  test("leaves a skill folder of the user's own in place", () => {
    mkdirSync(join(root, ".agents", "skills", "sideco"), { recursive: true });
    writeFileSync(join(root, ".agents", "skills", "sideco", "SKILL.md"), "mine");
    const said = setupAgy(root, bin());
    expect(readFileSync(join(root, ".agents", "skills", "sideco", "SKILL.md"), "utf8")).toBe("mine");
    expect(said.lines.join("\n")).toContain("left as it is");
  });

  test("open suggests it when agy is installed and the project lacks it, never after", () => {
    expect(agyHint(root, () => undefined)).toBeUndefined();
    expect(agyHint(root, () => "/usr/local/bin/agy")).toContain("sideco setup agy");
    setupAgy(root, bin());
    expect(existsSync(join(root, ".agents", "mcp_config.json"))).toBe(true);
    expect(agyHint(root, () => "/usr/local/bin/agy")).toBeUndefined();
  });
});
