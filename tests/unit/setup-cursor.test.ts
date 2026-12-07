/**
 * `sideco setup cursor` (T564): Cursor reads a project's MCP servers from .cursor/mcp.json, in the
 * same `mcpServers` shape as agy. The command declares Sideco there, beside what the user has, and
 * says what to do next in Cursor. It links no skill.
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { UsageError } from "../../src/cli/args.ts";
import { setup } from "../../src/cli/setup.ts";
import { setupCursor } from "../../src/cli/setup-cursor.ts";

const BIN = "/plugins/marketplaces/sideco/bin/sideco";
const CONFIG = join(".cursor", "mcp.json");

describe("sideco setup cursor", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "sideco-cursor-"));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  test("declares the server in .cursor/mcp.json and says what to do in Cursor", () => {
    const said = setupCursor(root, BIN);
    const config = JSON.parse(readFileSync(join(root, CONFIG), "utf8"));
    expect(config).toEqual({ mcpServers: { sideco: { command: BIN, args: ["mcp"] } } });
    expect(said.code).toBe(0);
    expect(said.lines[0]).toContain(".cursor/mcp.json");
    expect(said.lines.join("\n")).toMatch(/restart Cursor/i);
  });

  test("keeps the user's other servers", () => {
    mkdirSync(join(root, ".cursor"));
    writeFileSync(join(root, CONFIG), JSON.stringify({ mcpServers: { github: { command: "gh-mcp" } } }));
    setupCursor(root, BIN);
    const config = JSON.parse(readFileSync(join(root, CONFIG), "utf8"));
    expect(Object.keys(config.mcpServers)).toEqual(["github", "sideco"]);
  });

  test("run twice, says it is already there", () => {
    setupCursor(root, BIN);
    const again = setupCursor(root, BIN);
    expect(again.code).toBe(0);
    expect(again.lines[0]).toContain("already");
  });

  test("leaves a file it cannot read as it is, and fails", () => {
    mkdirSync(join(root, ".cursor"));
    writeFileSync(join(root, CONFIG), "{ not json");
    const said = setupCursor(root, BIN);
    expect(readFileSync(join(root, CONFIG), "utf8")).toBe("{ not json");
    expect(said.code).toBe(1);
    expect(said.lines.join("\n")).not.toMatch(/restart Cursor/i);
  });

  test("links no skill", () => {
    setupCursor(root, BIN);
    expect(existsSync(join(root, ".cursor", "skills"))).toBe(false);
    expect(existsSync(join(root, ".agents"))).toBe(false);
  });
});

describe("sideco setup", () => {
  test("names the agents it knows when given another", () => {
    expect(() => setup(["vim"], tmpdir())).toThrow(UsageError);
    expect(() => setup([], tmpdir())).toThrow("sideco setup agy|cursor");
  });
});
