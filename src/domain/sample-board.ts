/**
 * The sample board a newcomer may ask for on the empty home page (T529): a small event storming of a domain everyone
 * knows, ordering a coffee, whose notes say what to try. In English for now, as the rest of the welcome; its words
 * are listed on T529 for a translation later. The demo's seed (demo/seed.sideco) tells the same story at more length.
 */
import { boardMade } from "./board-from.ts";
import type { Command } from "./commands.ts";

export const SAMPLE_TITLE = "Ordering a coffee";

/** The commands that make the sample as board `board`, in one batch: its names (`@order`) live in that batch only. */
export function sampleBoard(board: string): Command[] {
  const add = (type: string, label: string, col: number, alias: string): Command => ({
    kind: "add",
    board,
    type,
    label,
    col,
    alias,
  });
  const link = (src: string, dst: string): Command => ({
    kind: "link",
    board,
    src: `@${src}`,
    dst: `@${dst}`,
  });
  return [
    boardMade(SAMPLE_TITLE, { id: board, format: "event-storming" }),
    add("actor", "Customer", 1, "customer"),
    add("command", "Order a coffee", 1, "order"),
    add("event", "Coffee ordered", 1, "ordered"),
    add("policy", "When ordered, brew it", 2, "brew"),
    add("event", "Coffee brewed", 2, "brewed"),
    add("hotspot", "What if nobody picks it up?", 3, "nobody"),
    link("customer", "order"),
    link("order", "ordered"),
    link("ordered", "brew"),
    link("brew", "brewed"),
    {
      kind: "note",
      board,
      target: "@ordered",
      text: "An event storming tells what happens, in order, left to right. Add the next event with the + of a column, rename a card with a double click, drag one to another column.",
    },
    {
      kind: "note",
      board,
      target: "@nobody",
      text: "A hotspot is an open question. Answer it in this thread, then press Send to Claude: Claude reads what you changed and carries on. To model your own domain, ask Claude in the terminal.",
    },
  ];
}
