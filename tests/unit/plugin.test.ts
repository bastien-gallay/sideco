/**
 * The plugin is configuration, and configuration drifts: every hook it registers
 * must be one the CLI reacts to, and every command the skill teaches must exist.
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BOARD_VERBS } from "../../src/cli/argv.ts";
import type { Server } from "../../src/cli/client.ts";
import { HOOK_EVENTS, REWAKE_WAIT_MS, runHook } from "../../src/cli/hook.ts";
import { CLI_VERBS } from "../../src/cli/main.ts";
import { LOCALES } from "../../src/domain/i18n.ts";
import { handler } from "../../src/server/http.ts";
import { Hub } from "../../src/server/hub.ts";
import { openJournal } from "../../src/server/journal.ts";
import { MESSAGES } from "../../src/web/messages.ts";

const ROOT = join(import.meta.dir, "..", "..");
const read = (path: string): string => readFileSync(join(ROOT, path), "utf8");

interface HookEntry {
  type: string;
  command: string;
  timeout?: number;
  asyncRewake?: boolean;
}
interface HooksFile {
  description?: string;
  hooks: Record<string, { matcher?: string; hooks: HookEntry[] }[]>;
}

const hooksFile = (): HooksFile => JSON.parse(read("hooks/hooks.json")) as HooksFile;
const entries = (file: HooksFile): [string, HookEntry][] =>
  Object.entries(file.hooks).flatMap(([event, groups]) =>
    groups.flatMap((group) => group.hooks.map((hook): [string, HookEntry] => [event, hook])),
  );

describe("the manifest", () => {
  test("names the plugin and carries the package's version", () => {
    const manifest = JSON.parse(read(".claude-plugin/plugin.json")) as Record<string, unknown>;
    const pkg = JSON.parse(read("package.json")) as { version: string };
    expect(manifest.name).toBe("sideco");
    expect(manifest.version).toBe(pkg.version);
    expect(typeof manifest.description).toBe("string");
  });

  test("declares the MCP server, started by the launcher as `sideco mcp` (T349)", () => {
    const manifest = JSON.parse(read(".claude-plugin/plugin.json")) as {
      mcpServers?: Record<string, { command: string; args: string[] }>;
    };
    expect(manifest.mcpServers).toEqual({
      // biome-ignore lint/suspicious/noTemplateCurlyInString: Claude Code expands it, not JavaScript.
      sideco: { command: "${CLAUDE_PLUGIN_ROOT}/bin/sideco", args: ["mcp"] },
    });
    // In the manifest, not in a .mcp.json at the root: that one would also be this repository's own project config.
    expect(existsSync(join(ROOT, ".mcp.json"))).toBe(false);
  });

  test("the launcher it points hooks at exists and is executable", () => {
    expect(statSync(join(ROOT, "bin", "sideco")).mode & 0o111).not.toBe(0);
  });
});

describe("hooks/hooks.json", () => {
  test("registers exactly the events the CLI reacts to", () => {
    expect(Object.keys(hooksFile().hooks).sort()).toEqual([...HOOK_EVENTS].sort());
  });

  test("every hook is the bundled launcher, quoted against spaces in the plugin path", () => {
    for (const [, hook] of entries(hooksFile())) {
      expect(hook.type).toBe("command");
      expect(hook.command).toMatch(/^"\$\{CLAUDE_PLUGIN_ROOT\}\/bin\/sideco" hook( --rewake)?$/);
    }
  });

  test("hooks on the agent's path are bounded to a few seconds", () => {
    for (const [event, hook] of entries(hooksFile())) {
      if (hook.asyncRewake) continue;
      expect(hook.timeout).toBeLessThanOrEqual(event === "SessionStart" ? 15 : 5);
    }
  });

  test("a background hook that can wake Claude is parked at a turn's end, one an API error cut, a session's start and an idle prompt (T336, T568)", () => {
    const waking = entries(hooksFile()).filter(([, hook]) => hook.asyncRewake);
    expect(waking.map(([event]) => event).sort()).toEqual([
      "Notification",
      "SessionStart",
      "Stop",
      "StopFailure",
    ]);
    for (const [, hook] of waking) {
      expect(hook.command).toEndWith("hook --rewake");
      expect((hook.timeout ?? 0) * 1000).toBeGreaterThan(REWAKE_WAIT_MS);
    }
    // Only when Claude Code says the prompt is idle: a turn cut short ends with no Stop.
    const idle = hooksFile().hooks.Notification?.find((group) =>
      group.hooks.some((hook) => hook.asyncRewake),
    );
    expect(idle?.matcher).toBe("idle_prompt");
  });

  test("the parked hook listens for a working day: a lunch or a meeting does not close it", () => {
    expect(REWAKE_WAIT_MS).toBeGreaterThanOrEqual(8 * 60 * 60 * 1000);
  });
});

describe("every registered event leaves a trace in the journal", () => {
  let dir: string;
  let hub: Hub;
  let server: Server;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "sideco-plugin-"));
    hub = new Hub(openJournal(dir));
    const handle = handler({
      hub,
      page: { html: "", build: "", worker: "" },
      root: "/repo",
      siteDir: join(dir, "site"),
    });
    server = {
      url: "http://127.0.0.1:1",
      links: "go",
      fetch: (url, init) =>
        handle(new Request(url, { ...init, headers: { host: "127.0.0.1:1", ...init?.headers } })),
    };
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  test.each([...HOOK_EVENTS])("%s", async (event) => {
    const fire = (name: string): Promise<unknown> => runHook(payload(name), {}, false, async () => server);
    // A task can only be completed once it exists.
    if (event === "TaskCompleted") await fire("TaskCreated");
    const before = hub.workspace.seq;
    await fire(event);
    expect(hub.workspace.seq).toBeGreaterThan(before);
  });
});

function payload(event: string): Record<string, unknown> {
  return {
    session_id: "s1",
    cwd: "/repo",
    hook_event_name: event,
    prompt: "p",
    tool_name: "Bash",
    tool_use_id: "t1",
    tool_input: { command: "ls" },
    task_id: "1",
    task_subject: "Tâche",
    message: "m",
  };
}

describe("the skill", () => {
  const skill = (): string => read("skills/sideco/SKILL.md");

  test("has the frontmatter Claude Code reads to decide when to load it", () => {
    const front = /^---\n([\s\S]*?)\n---\n/.exec(skill())?.[1] ?? "";
    expect(front).toMatch(/^name: sideco$/m);
    expect(/^description: (.+)$/m.exec(front)?.[1]?.length ?? 0).toBeGreaterThan(80);
  });

  test("teaches only commands that exist, in the skill and its reference", () => {
    const text = skill() + read("skills/sideco/commands.md");
    const taught = new Set([...text.matchAll(/\bsideco ([a-z][a-z-]*)/g)].map((match) => match[1] ?? ""));
    expect(taught.size).toBeGreaterThan(10);
    const known = new Set([...BOARD_VERBS, ...CLI_VERBS]);
    expect([...taught].filter((verb) => !known.has(verb))).toEqual([]);
  });

  test("teaches the loop: read before writing, pass the turn, wait for the human", () => {
    for (const verb of [
      "sideco show",
      "sideco apply",
      "sideco pass",
      "sideco wait",
      "sideco changes",
      "sideco focus",
    ])
      expect(skill()).toContain(verb);
  });

  test("stays short enough to be read whole", () => {
    expect(skill().split("\n").length).toBeLessThanOrEqual(140);
  });
});

test("the README shows how to install, and the guide how to try a clone", () => {
  expect(existsSync(join(ROOT, "README.md"))).toBe(true);
  expect(read("README.md")).toContain("claude plugin install sideco@sideco");
  expect(read("README.md")).toContain("docs/guide.md");
  expect(read("docs/guide.md")).toContain("--plugin-dir");
});

test("the repository is its own marketplace, so the plugin installs without --plugin-dir", () => {
  const plugin = JSON.parse(read(".claude-plugin/plugin.json")) as { name: string; version: string };
  const market = JSON.parse(read(".claude-plugin/marketplace.json")) as {
    name: string;
    owner: { name: string };
    plugins: { name: string; source: string; version: string; description: string }[];
  };
  expect(market.name).toBe("sideco");
  expect(market.owner.name).not.toBe("");
  expect(market.plugins).toHaveLength(1);
  expect(market.plugins[0]).toMatchObject({ name: plugin.name, source: "./", version: plugin.version });
  expect(read("README.md")).toContain("claude plugin install sideco@sideco");
});

test("the skill has the agent open the board itself, before it writes", () => {
  const loop = read("skills/sideco/SKILL.md").split("## The loop")[1]?.split("## Rules")[0] ?? "";
  expect(loop.indexOf("sideco open")).toBeGreaterThan(-1);
  expect(loop.indexOf("sideco open")).toBeLessThan(loop.indexOf("sideco apply"));
});

test("the skill names the hand-over button as the page shows it, in every language", () => {
  const skill = read("skills/sideco/SKILL.md");
  for (const locale of LOCALES) expect(skill).toContain(`"${MESSAGES[locale].handOver}"`);
});
