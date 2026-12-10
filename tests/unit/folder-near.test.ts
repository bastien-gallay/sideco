/**
 * Folders, finished (S527, T688, D81): a folder new by its name but nearly one there already, by its case, its
 * spaces or its accents, is taken, and said, naming the one there, so that an agent can correct itself; and the
 * published site's index groups the boards by folder, as the home page does.
 */
import { describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { toIndexHtml } from "../../src/domain/export/html.ts";
import { nearFolder } from "../../src/domain/folders.ts";
import { findBoard } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { runTool, TOOLS } from "../../src/server/mcp-tools.ts";
import { T0 } from "../support.ts";

const SHELF = `board new "Sprint" --format kanban --id sprint
folder "Équipe"
board new "Seul" --format kanban --id seul`;

const boards = [{ id: "sprint", folder: "Équipe" }, { id: "seul" }];

describe("a folder nearly one there already (T688)", () => {
  test("by its case, its spaces or its accents, the one there is named", () => {
    for (const name of ["équipe", "ÉQUIPE", " Équipe  ", "Equipe", "equipe"])
      expect(nearFolder(boards, name)).toBe("Équipe");
  });

  test("a name there already is nothing to say, even beside one it nearly is", () => {
    const both = [
      { id: "a", folder: "Équipe" },
      { id: "b", folder: "equipe" },
    ];
    expect(nearFolder(both, "equipe")).toBeUndefined();
    expect(nearFolder(both, "Équipe")).toBeUndefined();
    expect(["Équipe", "equipe"]).toContain(nearFolder(both, "EQUIPE") ?? "");
  });

  test("the very name, a name quite other, or none, is nothing to say", () => {
    for (const name of ["Équipe", "Produit", ""]) expect(nearFolder(boards, name)).toBeUndefined();
  });

  const hubOf = () => {
    const hub = new Hub(memoryJournal(), () => new Date(T0));
    hub.dispatch(parseBatch(SHELF, undefined).map(parseCommand), { actor: "human" });
    return hub;
  };
  const WARNED = 'folder "equipe" is new; "Équipe" is there already: the same one?';

  test("filing a board there is taken, with a warning naming the one there", () => {
    const hub = hubOf();
    const done = hub.dispatch([parseCommand({ kind: "folder", board: "seul", folder: "equipe" })], {
      actor: "agent",
    });
    expect(done.warnings).toContain(WARNED);
    expect(findBoard(hub.workspace, "seul")?.folder).toBe("equipe");
  });

  test("so does a board made in it, and a folder renamed to it", () => {
    const hub = hubOf();
    const made = hub.dispatch(
      [
        parseCommand({
          kind: "create-board",
          board: "retro",
          title: "Retro",
          format: "retro",
          folder: "equipe",
        }),
      ],
      { actor: "agent" },
    );
    expect(made.warnings).toContain(WARNED);
    // Apart: "equipe" is there now, the board just made carries it.
    const other = hubOf();
    other.dispatch([parseCommand({ kind: "folder", board: "seul", folder: "Produit" })], { actor: "human" });
    const renamed = other.dispatch(
      [parseCommand({ kind: "rename-folder", folder: "Produit", to: "equipe" })],
      {
        actor: "agent",
      },
    );
    expect(renamed.warnings).toContain(WARNED);
  });

  test("a batch that names it three times is warned once", () => {
    const hub = hubOf();
    hub.dispatch(
      parseBatch('board new "A" --format kanban --id a\nboard new "B" --format kanban --id b', undefined).map(
        parseCommand,
      ),
      { actor: "human" },
    );
    const done = hub.dispatch(
      ["seul", "a", "b"].map((board) => parseCommand({ kind: "folder", board, folder: "equipe" })),
      { actor: "agent" },
    );
    expect(done.warnings).toEqual([WARNED]);
  });

  test("the very name says nothing", () => {
    const hub = hubOf();
    const done = hub.dispatch([parseCommand({ kind: "folder", board: "seul", folder: "Équipe" })], {
      actor: "agent",
    });
    expect(done.warnings).toEqual([]);
  });

  test("the MCP says it in its answer", async () => {
    const hub = hubOf();
    const tool = TOOLS.find((t) => t.name === "sideco_boards");
    if (!tool) throw new Error("no sideco_boards");
    const said = await runTool(
      tool,
      { hub, session: "agent-1" },
      { action: "folder", board: "seul", folder: "equipe" },
    );
    expect(said.isError).toBe(false);
    expect(said.text).toContain(WARNED);
  });
});

describe("the published index, by folder (T688)", () => {
  const META = { exportedAt: T0, locale: "en" as const };
  const entry = (id: string, folder?: string) => ({
    id,
    title: id,
    format: "kanban",
    elements: 1,
    ...(folder ? { folder } : {}),
  });

  test("the boards of no folder first, then each folder under its name, in the home page's order", () => {
    const html = toIndexHtml("Boards", [entry("b", "Produit"), entry("a"), entry("c", "Équipe")], META);
    const at = (text: string) => html.indexOf(text);
    expect(at('href="a.html"')).toBeLessThan(at("<h2>Équipe</h2>"));
    expect(at("<h2>Équipe</h2>")).toBeLessThan(at('href="c.html"'));
    expect(at('href="c.html"')).toBeLessThan(at("<h2>Produit</h2>"));
    expect(at("<h2>Produit</h2>")).toBeLessThan(at('href="b.html"'));
    expect(html).toContain("3 boards, published on 2026-11-17.");
  });

  test("with no folder at all, one table and no heading", () => {
    const html = toIndexHtml("Boards", [entry("a"), entry("b")], META);
    expect(html).not.toContain("<h2>");
    expect(html.match(/<table class="index">/g)?.length).toBe(1);
  });

  test("a folder's name is escaped", () => {
    expect(toIndexHtml("Boards", [entry("a", "R&D <x>")], META)).toContain("<h2>R&amp;D &lt;x&gt;</h2>");
  });
});
