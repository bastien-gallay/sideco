/**
 * The page's Undo and Redo follow the trail of whoever reads it (T473): a guest
 * through the public host sees and takes back their own last gesture, never the
 * owner's; on this machine, the owner's, as before. The companion says whose
 * trail it is (api/reader); until it does, the page reads the owner's.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { parseBatch } from "../../src/cli/argv.ts";
import { parseCommand } from "../../src/domain/commands.ts";
import { Hub } from "../../src/server/hub.ts";
import { memoryJournal } from "../../src/server/journal.ts";
import { askReader, readerIs, readerTrail } from "../../src/web/reader.ts";
import { redoTarget, undoTarget } from "../../src/web/view.ts";
import { ORDERING, T0 } from "../support.ts";

const ANNE = "anne@example.org";

afterEach(() => readerIs("human"));

function workspace() {
  const hub = new Hub(memoryJournal(), () => new Date(T0));
  const run = (text: string, author?: string) =>
    hub.dispatch(parseBatch(text, "commande").map(parseCommand), { actor: "human", author });
  hub.dispatch(parseBatch(ORDERING, "commande").map(parseCommand), { actor: "agent" });
  return { hub, run };
}

describe("the page's Undo follows its reader (T473)", () => {
  test("a guest's Undo aims at their own gesture; the owner's, at theirs", () => {
    const { hub, run } = workspace();
    run('rename C1 "Anne"', ANNE);
    expect(undoTarget(hub.workspace, "commande")).toBeUndefined();
    readerIs(ANNE);
    expect(undoTarget(hub.workspace, "commande")).toBe("commande");
    run("undo", ANNE);
    expect(undoTarget(hub.workspace, "commande")).toBeUndefined();
    expect(redoTarget(hub.workspace, "commande")).toBe("commande");
    readerIs("human");
    expect(redoTarget(hub.workspace, "commande")).toBeUndefined();
  });

  test("the companion says whose trail the reader's is, with whether they hand over", async () => {
    const answering = (body: unknown) => async () => Response.json(body);
    expect(readerTrail()).toBe("human");
    expect(await askReader(answering({ handsOver: false, trail: ANNE }))).toEqual({ handsOver: false });
    expect(readerTrail()).toBe(ANNE);
    // A companion that does not say leaves the owner's trail.
    readerIs("human");
    await askReader(answering({ handsOver: true }));
    expect(readerTrail()).toBe("human");
    expect(await askReader(async () => Promise.reject(new Error("offline")))).toEqual({ handsOver: true });
    expect(readerTrail()).toBe("human");
  });
});
