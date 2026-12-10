/**
 * How a card stands on the board: where it is, and whether it is chosen, linking, fresh, pointed at. Out of
 * board-view.ts (T614, tidy-first): what a card wears as it is painted, apart from how the board paints it.
 */
import type { Scene } from "../domain/layout/index.ts";
import type { Board } from "../domain/workspace.ts";
import { state } from "./store.ts";

/** The halo of a card moved again while it still shows: lit from the start, as for the first move. */
function relight(g: SVGGElement, moved: number): void {
  const again = g.dataset.movedAt !== undefined;
  g.dataset.movedAt = String(moved);
  if (again) for (const glow of g.querySelector(".card-halo")?.getAnimations() ?? []) glow.currentTime = 0;
}

/** Stands the card; `held`, a card in the human's hand stays where the hand has it, whatever arrives meanwhile. */
export function standCard(
  on: Board,
  g: SVGGElement,
  card: Scene["cards"][number],
  isNew: boolean,
  held: boolean,
): void {
  const focus = on.focus?.ids;
  g.setAttribute("aria-pressed", String(state.selected === card.id));
  if (!held) g.style.transform = `translate(${card.x}px, ${card.y}px)`;
  g.classList.toggle("is-selected", state.selected === card.id);
  g.classList.toggle("is-link-source", state.linking === card.id);
  const moved = state.fresh.get(`${on.id}/${card.id}`);
  g.classList.toggle("is-fresh", moved !== undefined);
  // Moved by a session, it glides softer, and a halo says it arrived (T614); moved again, the halo lights anew.
  g.classList.toggle("by-session", Boolean(moved));
  if (moved && g.dataset.movedAt !== String(moved)) relight(g, moved);
  g.classList.toggle("is-new", isNew);
  g.classList.toggle("is-focus", focus?.includes(card.id) ?? false);
  g.classList.toggle("is-dim", focus !== undefined && !focus.includes(card.id));
}
