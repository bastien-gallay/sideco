/**
 * What the empty home offers to make (T529, T375): the sample board, and the templates, each a button and what it
 * makes. One click makes the boards in one batch and opens the first; nothing is written to the project unasked. The
 * words are in English for now, as the rest of the welcome. The page plans a template with no decide (templates.ts).
 */
import { shippedCommands, TEMPLATES } from "../domain/templates.ts";
import { h } from "./dom.ts";
import { changed, openBoard, sendTogether, state } from "./store.ts";

/** A button and what it makes; `make` gives the commands and the board to open. */
export function offer(
  label: string,
  says: string,
  live: boolean,
  make: () => { commands: Parameters<typeof sendTogether>[0]; open: string | undefined },
): HTMLElement {
  let making = false;
  // A second click while the first is under way would ask for the same boards again.
  const click = async (): Promise<void> => {
    if (making) return;
    making = true;
    try {
      const { commands, open } = make();
      if ((await sendTogether(commands)) && open) openBoard(open);
    } catch (error) {
      // A template that no longer loads is said where a refused gesture is, and the button stays usable.
      state.error = error instanceof Error ? error.message : String(error);
      changed();
    } finally {
      making = false;
    }
  };
  return h(
    "p",
    { class: "offer" },
    h("button", { type: "button", class: "primary", disabled: !live, onclick: () => void click() }, label),
    h("span", {}, says),
  );
}

export const templateOffers = (live: boolean): HTMLElement[] =>
  TEMPLATES.map((template) =>
    offer(`Start with ${template.name}`, template.says, live, () => {
      const { boards, commands } = shippedCommands(state.live, template);
      return { commands, open: boards[0] };
    }),
  );
