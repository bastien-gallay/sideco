/**
 * A workshop's guide, folded under its question in the palette (T530): what it is for, how a session runs, and what
 * to ask Claude. Until this browser has opened a workshop's guide once, a tag points at it (T529's "3 bis"). Kept in
 * this browser only. In English for now, as the guides' text.
 */
import type { Format } from "../domain/formats.ts";
import { type Child, h } from "./dom.ts";

const WORDS = { open: "How it works", fresh: "New", ask: "To start one, ask Claude:" };
const SEEN = "sideco.guides-seen";

/** The workshops whose guide this browser has opened once, read at load. */
const seen = ((): Set<string> => {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(SEEN) ?? "[]");
    return new Set(Array.isArray(kept) ? kept.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set<string>();
  }
})();
/** The guides open in this visit: a repaint of the palette keeps them open. */
const opened = new Set<string>();

function toggled(id: string, open: boolean): void {
  if (!open) {
    opened.delete(id);
    return;
  }
  opened.add(id);
  if (seen.has(id)) return;
  seen.add(id);
  try {
    localStorage.setItem(SEEN, JSON.stringify([...seen]));
  } catch {
    // Nothing kept: the tag comes back next visit.
  }
}

export function workshopGuide(format: Format): Child {
  const { what, how, ask } = format.guide;
  return h(
    "details",
    { class: "guide", open: opened.has(format.id) },
    h(
      "summary",
      {
        // On the click, not on `toggle`: a click in the palette may repaint it before a `toggle` would come (a flow
        // lets go of its chosen card), and the guide opened would be forgotten. Keys open it by a click too.
        onclick: (event: Event) => {
          const details = (event.currentTarget as HTMLElement).parentElement as HTMLDetailsElement;
          toggled(format.id, !details.open);
        },
      },
      WORDS.open,
      !seen.has(format.id) && h("span", { class: "guide-new" }, WORDS.fresh),
    ),
    h("p", {}, what),
    h("ol", {}, ...how.map((step) => h("li", {}, step))),
    h("p", { class: "guide-ask" }, WORDS.ask, " ", h("q", {}, ask)),
  );
}
