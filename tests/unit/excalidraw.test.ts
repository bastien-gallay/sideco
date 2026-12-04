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
  angle?: number;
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

  test("a story map's slices stand apart, room for each name above its frame, their cards still inside (T441)", () => {
    const elements = read(LANED_MAP).elements;
    const slices = elements.filter((e) => e.type === "frame");
    for (const [above, below] of slices.slice(0, -1).map((f, k) => [f, slices[k + 1]] as const))
      expect((below?.y ?? 0) - (above.y + above.height)).toBeGreaterThanOrEqual(20);
    for (const card of elements.filter((e) => e.type === "rectangle" && e.frameId)) {
      const frame = slices.find((f) => f.id === card.frameId);
      expect(card.y).toBeGreaterThanOrEqual(frame?.y ?? Number.NaN);
      expect(card.y + card.height).toBeLessThanOrEqual((frame?.y ?? 0) + (frame?.height ?? 0));
    }
  });

  test("an impact-effort's axes are two arrows, their names and their ends written, out of the frames (T441)", () => {
    const elements = read(`board new "P" --format impact-effort --id p
add item "A" --lane quick
axis y "Valeur" "Faible" "Forte"
axis x "Coût" "Bas" "Haut"`).elements;
    const arrows = elements.filter((e) => e.type === "arrow");
    expect(arrows).toHaveLength(2);
    for (const arrow of arrows) {
      expect(arrow.frameId).toBeNull();
      expect(arrow.startBinding).toBeNull();
      expect(arrow.endArrowhead).toBe("arrow");
    }
    const written = (words: string) => elements.find((e) => e.type === "text" && e.text === words);
    for (const words of ["Valeur", "Faible", "Forte", "Coût", "Bas", "Haut"]) {
      expect(written(words)).toBeDefined();
      expect(written(words)?.frameId).toBeNull();
    }
    // The way each grows: Valeur up, its words turned to read along it; Coût to the right.
    const [up, right] = [arrows.find((a) => a.id === "axis-y"), arrows.find((a) => a.id === "axis-x")];
    expect(up?.points?.at(-1)?.[1]).toBeLessThan(0);
    expect(right?.points?.at(-1)?.[0]).toBeGreaterThan(0);
    expect(written("Valeur")?.angle).toBeCloseTo((3 * Math.PI) / 2);
    expect(written("Coût")?.angle).toBe(0);
    expect(written("Faible")?.y ?? 0).toBeGreaterThan(written("Forte")?.y ?? 0);
    expect(written("Bas")?.x ?? 0).toBeLessThan(written("Haut")?.x ?? 0);
  });
});
