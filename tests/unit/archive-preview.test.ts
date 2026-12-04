/** What the Archive… dialog shows before anything moves (T443). */
import { describe, expect, test } from "bun:test";
import { findBoard } from "../../src/domain/workspace.ts";
import { archiveFor, previewOf } from "../../src/web/archive-preview.ts";
import { table } from "../support.ts";

const board = () => {
  const { ws } = table(`
board new "Backlog" --format kanban --id backlog
add story "Panier" --lane doing
add task "Prix" --from S1 --lane done
add task "Remise" --lane done
add task "Stock" --lane todo
add task "Export" --lane done
link T2 T3
`);
  const found = findBoard(ws, "backlog");
  if (!found) throw new Error("no board");
  return found;
};

describe("the preview of an archive (T443)", () => {
  test("each card by its id and title; one that stays names what holds it, its story as such", () => {
    const b = board();
    const preview = previewOf(
      b,
      {
        take: ["T4"],
        stay: [
          { id: "T1", open: ["S1"] },
          { id: "T2", open: ["T3"] },
        ],
      },
      "en",
    );
    expect(preview.leaving).toEqual(["T4 Export"]);
    expect(preview.staying).toEqual([
      "T1 Prix — held by its story S1 Panier",
      "T2 Remise — held by T3 Stock",
    ]);
  });

  test("in French too", () => {
    const preview = previewOf(board(), { take: [], stay: [{ id: "T1", open: ["S1"] }] }, "fr");
    expect(preview.staying).toEqual(["T1 Prix — tenue par sa story S1 Panier"]);
  });

  test("the board offered first: its own archive, then one named an archive, then the first other", () => {
    expect(archiveFor("backlog", [{ id: "notes" }, { id: "old-archive" }, { id: "backlog-archive" }])).toBe(
      "backlog-archive",
    );
    expect(archiveFor("backlog", [{ id: "notes" }, { id: "old-archive" }])).toBe("old-archive");
    expect(archiveFor("backlog", [{ id: "notes" }])).toBe("notes");
    expect(archiveFor("backlog", [])).toBeUndefined();
  });
});
