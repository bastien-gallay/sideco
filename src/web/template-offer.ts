/**
 * The templates offered on the empty home (T375, S52): one click makes a template's boards, in one batch, and opens
 * the first. As the sample board (T529), nothing is written to the project unasked, and the words are in English for
 * now, as the rest of the welcome.
 */
import { templateCommands } from "../domain/template.ts";
import { TEMPLATES, type Template } from "../domain/templates.ts";
import { h } from "./dom.ts";
import { openBoard, sendTogether, state } from "./store.ts";

const WORDS = {
  intro: "Or start with a set of empty boards:",
  button: (name: string) => `Start with ${name}`,
};

export function templateOffer(live: boolean): HTMLElement {
  let making = false;
  // A second click while the first is under way would ask for the same boards again.
  const make = async (template: Template): Promise<void> => {
    if (making) return;
    making = true;
    const { boards, commands } = templateCommands(state.live, template.files, "human");
    if ((await sendTogether(commands)) && boards[0]) openBoard(boards[0]);
    making = false;
  };
  return h(
    "div",
    { class: "templates" },
    h("p", {}, WORDS.intro),
    h(
      "ul",
      {},
      ...TEMPLATES.map((template) =>
        h(
          "li",
          {},
          h(
            "button",
            { type: "button", disabled: !live, onclick: () => void make(template) },
            WORDS.button(template.name),
          ),
          h("span", {}, template.says),
        ),
      ),
    ),
  );
}
