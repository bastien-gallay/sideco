/**
 * Where a card carried by the pointer would land: its step or lane outlined,
 * and a line between the two cards it would go between, or under the last.
 */
import { activitySpans, holds } from "../domain/activities.ts";
import type { Scene, Target } from "../domain/layout/index.ts";
import type { Band, Card } from "../domain/layout/scene.ts";
import type { Board } from "../domain/workspace.ts";

export function showDrop(
  marks: { hint: SVGRectElement; line: SVGRectElement },
  scene: Scene,
  board: Board,
  target: Target,
  moving: string | undefined,
): void {
  const { hint } = marks;
  const band =
    target.kind === "cell"
      ? scene.bands.find((b) => b.kind === "step" && b.id === String(target.col))
      : target.kind === "slot"
        ? scene.bands.find((b) => b.kind === "lane" && b.id === target.lane)
        : undefined;
  // A sequence has no band: a message carried shows only the row it would take (T598).
  if (target.kind === "order") {
    hint.setAttribute("visibility", "hidden");
    const message = scene.cards.find((c) => c.id === moving)?.arrow;
    const rows = scene.cards.filter((c) => c.arrow && c.id !== moving);
    const at = message ? (rows.find((c) => c.id === target.before) ?? rows.at(-1)) : undefined;
    drawLine(marks.line, at, target.before !== undefined);
    return;
  }
  if (!band) {
    hint.setAttribute("visibility", "hidden");
    marks.line.setAttribute("visibility", "hidden");
    return;
  }
  outline(hint, band);
  showDropLine(marks.line, scene, board, target, moving);
}

/** The hint drawn just inside a band. */
function outline(hint: SVGRectElement, band: Band): void {
  hint.setAttribute("x", String(band.x + 2));
  hint.setAttribute("y", String(band.y + 2));
  hint.setAttribute("width", String(band.w - 4));
  hint.setAttribute("height", String(band.h - 4));
  hint.setAttribute("visibility", "visible");
}

/** The band of the folded activity whose columns hold `col`, if one does. */
function foldBand(scene: Scene, board: Board, col: number): Band | undefined {
  const span = activitySpans(board).find((s) => holds(s, col));
  return scene.bands.find((b) => b.kind === "activity" && b.folded === true && b.id === span?.id);
}

/** Where in its cell or lane the card would land: a line between two cards, or under the last. */
function showDropLine(
  dropLine: SVGRectElement,
  scene: Scene,
  board: Board,
  target: Target,
  moving: string | undefined,
): void {
  const peers =
    target.kind === "cell" || target.kind === "slot"
      ? board.elements.filter(
          (e) =>
            e.id !== moving &&
            (target.kind === "cell"
              ? e.col === target.col && e.type === target.type
              : target.kind === "slot" && e.lane === target.lane),
        )
      : [];
  const before = target.kind === "cell" || target.kind === "slot" ? target.before : undefined;
  drawLine(
    dropLine,
    scene.cards.find((c) => c.id === (before ?? peers.at(-1)?.id)),
    before !== undefined,
  );
}

/** The line just above the card the drop lands before, or just under the last one; none with no card. */
function drawLine(dropLine: SVGRectElement, at: Card | undefined, above: boolean): void {
  if (!at) {
    dropLine.setAttribute("visibility", "hidden");
    return;
  }
  dropLine.setAttribute("x", String(at.x));
  dropLine.setAttribute("y", String(above ? at.y - 6 : at.y + at.h + 2));
  dropLine.setAttribute("width", String(at.w));
  dropLine.setAttribute("visibility", "visible");
}

/**
 * Where a step dragged by its heading would land: a bar on the side of the step it would take the place of; into a
 * folded activity, the activity outlined (T525).
 */
export function showStepDrop(
  hint: SVGRectElement,
  scene: Scene,
  board: Board,
  from: number,
  to: number | undefined,
): void {
  const band = scene.bands.find((b) => b.kind === "step" && b.id === String(to));
  const fold = to === undefined || band ? undefined : foldBand(scene, board, to);
  if (fold) {
    hint.classList.remove("is-lane-drop");
    outline(hint, fold);
    return;
  }
  if (to === undefined || !band) {
    hint.setAttribute("visibility", "hidden");
    return;
  }
  // The bar stands on the side of the step it would take the place of, the side it comes from.
  const edge = to > from ? band.x + band.w : band.x;
  hint.classList.add("is-lane-drop");
  hint.setAttribute("x", String(edge - 3));
  hint.setAttribute("y", String(band.y));
  hint.setAttribute("width", "6");
  hint.setAttribute("height", String(band.h));
  hint.setAttribute("visibility", "visible");
}
