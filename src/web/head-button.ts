/**
 * A button drawn in a lane's heading, as the fold (S307) and Archive… (T443): pressed by a click, or by
 * Enter and Space without a modifier, for the board on screen. A press that travels is a carry of the
 * lane by its heading, never a press of the button; the board's own click and keys do not see it.
 */
import { isCarry } from "./fold-rules.ts";

/** Answers the buttons of `root` that carry `attr`, given the value they carry and whether a key pressed it. */
export function mountHeadButton(
  root: SVGSVGElement,
  attr: string,
  act: (value: string, byKey: boolean) => boolean,
): void {
  let pressed: { x: number; y: number } | undefined;
  const valueAt = (event: Event): string | undefined =>
    (event.target as Element | null)?.closest?.<SVGElement>(`[${attr}]`)?.getAttribute(attr) ?? undefined;
  const press = (event: Event, value: string, byKey: boolean): void => {
    if (!act(value, byKey)) return;
    event.stopPropagation();
    event.preventDefault();
  };
  root.addEventListener("pointerdown", (event) => {
    pressed = { x: event.clientX, y: event.clientY };
  });
  root.addEventListener(
    "click",
    (event) => {
      const value = valueAt(event);
      // A click with no press of its own, as a reader's tool makes one, has travelled nowhere.
      const from = event.detail === 0 ? undefined : pressed;
      pressed = undefined;
      const travelled = from ? Math.hypot(event.clientX - from.x, event.clientY - from.y) : 0;
      // Counted as the board counts it.
      if (value !== undefined && !isCarry(travelled, root.getScreenCTM()?.a ?? 1)) press(event, value, false);
    },
    true,
  );
  root.addEventListener(
    "keydown",
    (event) => {
      const value = valueAt(event);
      // ⌘↵ or Ctrl+Enter is the page's: it hands the turn over.
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (value !== undefined && (event.key === "Enter" || event.key === " ")) press(event, value, true);
    },
    true,
  );
}
