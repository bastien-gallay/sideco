import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Command } from "../../src/domain/commands.ts";
import { citations } from "../../src/domain/markdown.ts";
import { deadLinks } from "../../src/server/dead-links.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal, openJournal } from "../../src/server/journal.ts";
import { run } from "../../src/server/mcp-args.ts";

let root: string;
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "sideco-links-"));
  mkdirSync(join(root, "docs"));
  writeFileSync(join(root, "docs", "here.md"), "x");
  mkdirSync(join(root, "scripts"));
  writeFileSync(join(root, "scripts", "run.sh"), "#!/bin/sh\n", { mode: 0o755 });
  Bun.spawnSync(["git", "init", "-q"], { cwd: root });
  Bun.spawnSync(["git", "add", "docs/here.md", "scripts/run.sh"], { cwd: root });
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

/** A kanban with T1 on it, and T2 removed from it, in a hub that checks links against `root`. */
function board(): Hub {
  const hub = new Hub(memoryJournal(), undefined, deadLinks(root));
  hub.dispatch(
    [
      { kind: "create-board", board: "b", title: "B", format: "kanban" },
      { kind: "add", board: "b", type: "task", label: "Kept" },
      { kind: "add", board: "b", type: "task", label: "Gone" },
      { kind: "remove", board: "b", id: "T2" },
    ],
    { actor: "agent" },
  );
  return hub;
}

const said = (hub: Hub, command: Command): string[] => hub.dispatch([command], { actor: "agent" }).warnings;

describe("the files and cards a text cites", () => {
  test("are its paths, written bare, in code or as a link, and its #IDs; not the web nor code blocks", () => {
    const text =
      "See docs/a.md, `src/b.ts:12` and [the guide](docs/guide.md).\n- #T3 and [web](https://x.dev)\n```\ndocs/no.md #T9\n```";
    expect(citations(text)).toEqual({ files: ["docs/a.md", "src/b.ts:12", "docs/guide.md"], cards: ["T3"] });
  });
});

describe("a link that leads nowhere is told, the text written all the same (T594)", () => {
  test("a file the repository does not hold", () => {
    const hub = board();
    expect(said(hub, { kind: "note", board: "b", text: "In docs/missing.md and docs/here.md" })).toEqual([
      "docs/missing.md is not a file of the repository",
    ]);
    expect(hub.workspace.boards[0]?.notes).toHaveLength(1);
  });

  test("a card on no board, but not one kept or removed, nor one made in the same batch", () => {
    const hub = board();
    expect(said(hub, { kind: "note", board: "b", text: "#T999 after #T1 and #T2" })).toEqual([
      "#T999 is on no board",
    ]);
    const done = hub.dispatch(
      [
        { kind: "add", board: "b", type: "task", label: "New" },
        { kind: "note", board: "b", text: "see #T3" },
      ],
      { actor: "agent" },
    );
    expect(done.warnings).toEqual([]);
  });

  test("in a reply, a detail, and a card's detail as it is added", () => {
    const hub = board();
    hub.dispatch([{ kind: "note", board: "b", text: "open" }], { actor: "agent" });
    expect(said(hub, { kind: "reply", board: "b", to: "N1", text: "#T404" })).toEqual([
      "#T404 is on no board",
    ]);
    expect(said(hub, { kind: "annotate", board: "b", id: "T1", detail: "docs/gone.md" })).toEqual([
      "docs/gone.md is not a file of the repository",
    ]);
    expect(said(hub, { kind: "add", board: "b", type: "task", label: "X", detail: "#T77" })).toEqual([
      "#T77 is on no board",
    ]);
  });

  test("each once, and not for a text that only renames", () => {
    const hub = board();
    expect(said(hub, { kind: "note", board: "b", text: "#T9 #T9 docs/x.md docs/x.md" })).toEqual([
      "docs/x.md is not a file of the repository",
      "#T9 is on no board",
    ]);
    expect(said(hub, { kind: "rename", board: "b", id: "T1", label: "#T9 docs/x.md" })).toEqual([]);
  });

  test("the agent reads the same warning through MCP", () => {
    const hub = board();
    const answer = run({ hub, session: "s1" }, { kind: "note", board: "b", text: "see #T999" });
    expect(answer).toContain("warning: #T999 is on no board");
  });

  test("only to the agent: the page and a visitor writing as the human are told nothing", () => {
    const hub = board();
    expect(
      hub.dispatch([{ kind: "note", board: "b", text: "#T999 docs/x.md" }], { actor: "human" }).warnings,
    ).toEqual([]);
  });

  test("a script the repository holds is no dead link", () => {
    expect(said(board(), { kind: "note", board: "b", text: "scripts/run.sh" })).toEqual([]);
  });

  test("an image cited at its path under the data folder is read as it is kept", () => {
    const dir = join(root, "data folder");
    const hub = new Hub(openJournal(dir), undefined, deadLinks(root));
    hub.dispatch([{ kind: "create-board", board: "b", title: "B", format: "kanban" }], { actor: "agent" });
    const image = `![shot](<${dir}/files/${"a".repeat(64)}.png>)`;
    expect(said(hub, { kind: "note", board: "b", text: image })).toEqual([]);
    rmSync(dir, { recursive: true, force: true });
  });

  test("a check that fails leaves the batch written, with nothing to warn of", () => {
    const hub = new Hub(memoryJournal(), undefined, deadLinks(join(root, "gone")));
    hub.dispatch([{ kind: "create-board", board: "b", title: "B", format: "kanban" }], { actor: "agent" });
    expect(said(hub, { kind: "note", board: "b", text: "docs/x.md" })).toEqual([]);
    expect(hub.workspace.boards[0]?.notes).toHaveLength(1);
  });
});
