/**
 * A folder renamed is taken back by one undo (T692, D84, D85): each board keeps its own gesture, marked as one
 * of the same command; an undo or a redo on any of them takes back them all, or none, naming the board in the way.
 */
import { describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { findBoard, replay } from "../../src/domain/workspace.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { T0, table } from "../support.ts";

const SHELF = `board new "Sprint" --format kanban --id sprint
folder "Équipe"
board new "Rétro" --format retro --id retro
folder "Équipe"
board new "Revue" --format kanban --id revue
folder "Équipe"
board new "Carte" --format story-map --id carte
folder "Produit"
board new "Seul" --format kanban --id seul`;

const folders = (t: ReturnType<typeof table>) =>
  Object.fromEntries(t.ws.boards.map((b) => [b.id, b.folder ?? ""]));

const BEFORE = { sprint: "Équipe", retro: "Équipe", revue: "Équipe", carte: "Produit", seul: "" };

describe("one undo takes a folder's renaming back (T692)", () => {
  for (const on of ["sprint", "retro", "revue"])
    test(`undone on ${on}: every board of it is back in its folder`, () => {
      const t = table(SHELF);
      t.do({ kind: "rename-folder", folder: "Équipe", to: "Squad" });
      t.do({ kind: "undo", board: on });
      expect(folders(t)).toEqual(BEFORE);
    });

  test("redone on another board: every board takes the new name again", () => {
    const t = table(SHELF);
    t.do({ kind: "rename-folder", folder: "Équipe", to: "Squad" });
    t.do({ kind: "undo", board: "sprint" });
    t.do({ kind: "redo", board: "revue" });
    expect(folders(t)).toMatchObject({ sprint: "Squad", retro: "Squad", revue: "Squad", carte: "Produit" });
    t.do({ kind: "undo", board: "retro" });
    expect(folders(t)).toEqual(BEFORE);
  });

  test("two folders made one: the undo gives back both, the boards that were in the other stay there", () => {
    const t = table(SHELF);
    t.do({ kind: "rename-folder", folder: "Équipe", to: "Produit" });
    expect(folders(t)).toMatchObject({ sprint: "Produit", carte: "Produit" });
    t.do({ kind: "undo", board: "retro" });
    expect(folders(t)).toEqual(BEFORE);
  });

  test("a folder emptied: the undo files its boards back in it", () => {
    const t = table(SHELF);
    t.do({ kind: "rename-folder", folder: "Équipe", to: "" });
    t.do({ kind: "undo", board: "sprint" });
    expect(folders(t)).toEqual(BEFORE);
  });

  test("all or none: a board of it changed since by the same author refuses the undo, naming that board", () => {
    const t = table(SHELF);
    t.do({ kind: "rename-folder", folder: "Équipe", to: "Squad" });
    t.do({ kind: "folder", board: "retro", folder: "Ailleurs" });
    expect(() => t.do({ kind: "undo", board: "sprint" })).toThrow(/retro/);
    expect(folders(t)).toMatchObject({ sprint: "Squad", retro: "Ailleurs", revue: "Squad" });
    // Taken back on that board first, the renaming is whole again: one more undo takes it back.
    t.do({ kind: "undo", board: "retro" });
    t.do({ kind: "undo", board: "sprint" });
    expect(folders(t)).toEqual(BEFORE);
  });

  test("all or none: a board the other author changed since refuses the undo, naming that board", () => {
    const t = table(SHELF);
    t.do({ kind: "rename-folder", folder: "Équipe", to: "Squad" }, "human");
    t.do({ kind: "folder", board: "revue", folder: "Autre" }, "agent");
    expect(() => t.do({ kind: "undo", board: "sprint" }, "human")).toThrow(/revue/);
    expect(folders(t)).toMatchObject({ sprint: "Squad", retro: "Squad", revue: "Autre" });
  });

  test("a board's own filing is undone alone, as before", () => {
    const t = table(SHELF);
    t.do({ kind: "folder", board: "sprint", folder: "Ailleurs" });
    t.do({ kind: "undo", board: "sprint" });
    expect(folders(t)).toEqual(BEFORE);
  });

  test("a journal that never marked its renamings replays as it did: each board undone on its own", () => {
    const t = table(SHELF);
    t.do({ kind: "rename-folder", folder: "Équipe", to: "Squad" });
    const old = t.journal.map((e) => {
      const { spans: _, ...rest } = e as typeof e & { spans?: number };
      return rest;
    });
    const ws = replay(old as typeof t.journal);
    const fresh = replay(t.journal);
    expect(ws.boards.map((b) => b.folder)).toEqual(fresh.boards.map((b) => b.folder));
    const marked = (w: typeof ws) => w.boards.map((b) => b.trails.agent?.undo.at(-1)?.spans);
    expect(marked(ws).every((s) => s === undefined)).toBe(true);
    expect(new Set(marked(fresh).slice(0, 3)).size).toBe(1);
    expect(marked(fresh)[0]).toBeNumber();
  });
});

describe("the edges of one undo for a renaming (T692, review)", () => {
  test("sent together after a card, as the hub joins them: that board keeps the mark, one undo takes all back", () => {
    const hub = new Hub(memoryJournal(), () => new Date(T0));
    hub.dispatch(parseBatch(SHELF, undefined).map(parseCommand), { actor: "human" });
    const ctx = { actor: "agent" as const, session: "agent-1", together: true };
    hub.dispatch(
      [
        // The renaming's first event is on sprint, right after this one: the hub joins them in one gesture.
        { kind: "add", board: "sprint", type: "task", label: "Relire" },
        { kind: "rename-folder", folder: "Équipe", to: "Squad" },
      ],
      ctx,
    );
    hub.dispatch([{ kind: "undo", board: "retro" }], { actor: "agent", session: "agent-1" });
    const folder = (id: string) => findBoard(hub.workspace, id)?.folder ?? "";
    expect(["sprint", "retro", "revue", "seul"].map(folder)).toEqual(["Équipe", "Équipe", "Équipe", ""]);
    // The card sent with it, in the same gesture on sprint, is taken back with it.
    expect(findBoard(hub.workspace, "sprint")?.elements).toHaveLength(0);
  });

  test("a board of it removed since refuses the undo, naming it: the folder is not cut", () => {
    const t = table(SHELF);
    t.do({ kind: "rename-folder", folder: "Équipe", to: "Squad" });
    t.do({ kind: "remove-board", board: "revue" }, "human");
    expect(() => t.do({ kind: "undo", board: "sprint" })).toThrow(/revue/);
    expect(folders(t)).toMatchObject({ sprint: "Squad", retro: "Squad" });
  });

  test("undone anyway by the human: every board of it, the one the agent changed too", () => {
    const t = table(SHELF);
    t.do({ kind: "rename-folder", folder: "Équipe", to: "Squad" }, "human");
    t.do({ kind: "folder", board: "revue", folder: "Autre" }, "agent");
    t.do({ kind: "undo", board: "sprint", ifChanged: "overwrite" }, "human");
    expect(folders(t)).toEqual(BEFORE);
  });

  test("kept as it is: the refusal is written, nothing moves, no error", () => {
    const t = table(SHELF);
    t.do({ kind: "rename-folder", folder: "Équipe", to: "Squad" }, "human");
    t.do({ kind: "folder", board: "sprint", folder: "Autre" }, "agent");
    expect(() => t.do({ kind: "undo", board: "retro", ifChanged: "keep" }, "human")).not.toThrow();
    expect(folders(t)).toMatchObject({ sprint: "Autre", retro: "Squad", revue: "Squad" });
  });
});
