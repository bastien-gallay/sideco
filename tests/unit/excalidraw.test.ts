import { describe, expect, test } from "bun:test";
import { EXPORT_FORMATS, EXTENSION, exportBoard } from "../../src/domain/export/index.ts";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { FLOW, KANBAN, LANED_MAP, table } from "../support.ts";

const META = { exportedAt: "2026-12-04T10:00:00.000Z" };

interface Element {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  originalText?: string;
  containerId?: string | null;
  backgroundColor?: string;
  boundElements?: { id: string; type: string }[] | null;
  points?: number[][];
  startBinding?: { elementId: string } | null;
  endBinding?: { elementId: string } | null;
  endArrowhead?: string | null;
  isDeleted?: boolean;
  name?: string;
  frameId?: string | null;
}

const read = (source: string): { type: string; version: number; elements: Element[] } =>
  JSON.parse(exportBoard(table(source).board(), "excalidraw", META));

const byId = (elements: Element[]) => new Map(elements.map((e) => [e.id, e]));

describe("an export to Excalidraw (T438)", () => {
  test("is a format of its own, written to a .excalidraw file", () => {
    expect(EXPORT_FORMATS).toContain("excalidraw");
    expect(EXTENSION.excalidraw).toBe("excalidraw");
    const file = read(KANBAN);
    expect(file.type).toBe("excalidraw");
    expect(file.version).toBe(2);
  });

  test("each card of a kanban is a shape where the page draws it, its name inside cut as the page cuts it, in its colour", () => {
    const board = table(KANBAN).board();
    const scene = layoutBoard(board, "en");
    const elements = read(KANBAN).elements;
    const all = byId(elements);
    for (const card of scene.cards) {
      const shape = all.get(card.id);
      expect(shape).toMatchObject({ type: "rectangle", x: card.x, y: card.y, width: card.w, height: card.h });
      expect(shape?.backgroundColor).toBe(card.fill);
      const text = elements.find((e) => e.type === "text" && e.containerId === card.id);
      expect(text?.text).toBe(card.lines.join("\n"));
      expect(text?.originalText).toBe(card.label);
      expect(shape?.boundElements).toContainEqual({ id: text?.id ?? "", type: "text" });
    }
  });

  test("each link of a flow is an arrow bound to its two cards, its name on it; a plain link has no head", () => {
    const elements = read(`${FLOW}\nlink F1 F3 "voir aussi" --undirected`).elements;
    const all = byId(elements);
    const arrows = elements.filter((e) => e.type === "arrow");
    expect(arrows.map((a) => [a.startBinding?.elementId, a.endBinding?.elementId])).toEqual([
      ["F1", "D1"],
      ["D1", "F2"],
      ["D1", "F3"],
      ["F2", "O1"],
      ["F3", "D1"],
      ["F1", "F3"],
    ]);
    for (const arrow of arrows) {
      // Bound both ways: the card knows its arrow, so Excalidraw moves it with the card.
      for (const end of [arrow.startBinding?.elementId, arrow.endBinding?.elementId])
        expect(all.get(end ?? "")?.boundElements).toContainEqual({ id: arrow.id, type: "arrow" });
      expect(arrow.points?.[0]).toEqual([0, 0]);
      expect(arrow.points?.length).toBeGreaterThanOrEqual(2);
    }
    const named = (name: string) => {
      const label = elements.find((e) => e.type === "text" && e.text === name);
      return all.get(label?.containerId ?? "");
    };
    expect(named("oui")?.endBinding?.elementId).toBe("F2");
    expect(named("à réception")?.endArrowhead).toBe("arrow");
    expect(named("voir aussi")?.endArrowhead).toBeNull();
  });

  test("every id is used once, and the file names no element it does not hold", () => {
    const elements = read(FLOW).elements;
    const ids = elements.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of elements) {
      for (const bound of e.boundElements ?? []) expect(ids).toContain(bound.id);
      if (e.containerId) expect(ids).toContain(e.containerId);
    }
  });

  test("the same board gives the same file", () => {
    expect(exportBoard(table(FLOW).board(), "excalidraw", META)).toBe(
      exportBoard(table(FLOW).board(), "excalidraw", META),
    );
  });

  test("a kanban's lanes are frames, each holding its cards and their words (T439)", () => {
    const elements = read(KANBAN).elements;
    const frames = elements.filter((e) => e.type === "frame");
    expect(frames.map((f) => f.name)).toEqual(["To do", "Doing", "Done"]);
    const scene = layoutBoard(table(KANBAN).board(), "en");
    const frameOf = (id: string) =>
      frames.find((f) => f.id === elements.find((e) => e.id === id)?.frameId)?.name;
    expect(frameOf("T1")).toBe("Done");
    expect(frameOf("B1")).toBe("Doing");
    expect(frameOf("T1-text")).toBe("Done");
    for (const card of scene.cards) expect(frameOf(card.id)).toBeDefined();
    const lane = scene.bands.find((b) => b.id === "doing");
    expect(frames[1]).toMatchObject({ x: lane?.x, y: lane?.y, width: lane?.w, height: lane?.h });
  });

  test("an event storming's columns holding cards are frames; a story map's slices, its backbone outside them (T439)", () => {
    const storming = read(`board new "E" --format event-storming --id e
add event "Payée" --col 1
add command "Payer" --col 1
add event "Livrée" --col 2`).elements;
    const columns = storming.filter((e) => e.type === "frame");
    expect(columns.map((f) => f.name)).toEqual(["1", "2"]);
    expect(storming.find((e) => e.id === "C1")?.frameId).toBe(columns[0]?.id);

    const map = read(LANED_MAP).elements;
    const slices = map.filter((e) => e.type === "frame");
    expect(slices.map((f) => f.name)).toEqual(["Lot 1", "Lot 2", "To sort"]);
    expect(map.find((e) => e.id === "S4")?.frameId).toBe(slices[2]?.id);
    // Activities and steps stay above, in no frame.
    expect(map.find((e) => e.id === "A1")?.frameId).toBeNull();
  });

  test("a flow has no frame (T439)", () => {
    const elements = read(FLOW).elements;
    expect(elements.some((e) => e.type === "frame")).toBe(false);
    expect(elements.every((e) => e.frameId === null)).toBe(true);
  });
});
