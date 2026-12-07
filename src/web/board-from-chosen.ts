/**
 * A new board from the cards chosen (T366): « A new board… » in the menu that sends them elsewhere asks only for its
 * title, the first card's by default. The board takes the workshop of the one they leave, and the cards under their
 * ids, their links with them, as a move to another board does (T331); one gesture, so one Undo, on either board,
 * brings the cards home and takes the board away (T442). The page stays on the board they leave.
 */
import { boardFrom } from "../domain/board-from.ts";
import { findFormat } from "../domain/formats.ts";
import type { Locale } from "../domain/i18n.ts";
import type { Board } from "../domain/workspace.ts";
import { h } from "./dom.ts";
import { locale } from "./locale.ts";
import { sendTogether, state } from "./store.ts";

/** The menu's value that asks for a new board. */
export const NEW_BOARD = "new:";

const WORDS: Record<
  Locale,
  {
    item: string;
    heading: (cards: number) => string;
    title: string;
    says: (workshop: string) => string;
    cancel: string;
    create: (cards: number) => string;
    made: (title: string, cards: number) => string;
  }
> = {
  en: {
    item: "A new board…",
    heading: (cards) => `A new board from the ${cards} cards chosen`,
    title: "Its title",
    says: (workshop) =>
      `A ${workshop}, as this board. The cards go there under their ids, with the links between them; one Undo takes it all back.`,
    cancel: "Cancel",
    create: (cards) => `Create and move ${cards} cards`,
    made: (title, cards) => `${cards} cards moved to the new board ${title}: Undo takes it all back at once`,
  },
  fr: {
    item: "Un nouveau tableau…",
    heading: (cards) => `Un nouveau tableau avec les ${cards} cartes choisies`,
    title: "Son titre",
    says: (workshop) =>
      `Un atelier ${workshop}, comme ce tableau. Les cartes y passent sous leurs ids, avec les liens entre elles ; un Undo défait le tout.`,
    cancel: "Annuler",
    create: (cards) => `Créer et déplacer ${cards} cartes`,
    made: (title, cards) =>
      `${cards} cartes déplacées vers le nouveau tableau ${title} : Undo défait le tout d'un coup`,
  },
};

/** The menu's choice of a new board. */
export const newBoardOption = (): HTMLElement => h("option", { value: NEW_BOARD }, WORDS[locale].item);

const ask = h("dialog", { class: "sheet board-from" });
let making = false;

/** Asks for the new board's title; created, the cards are on it, and `speak` says so. */
export function askBoardFrom(board: Board, ids: readonly string[], speak: (words: string) => void): void {
  if (!ask.isConnected) document.body.append(ask);
  const w = WORDS[locale];
  const first = board.elements.find((e) => e.id === ids[0])?.label ?? board.title;
  const title = h("input", { type: "text", name: "title", required: true, maxlength: 120, value: first });
  const create = async (event: Event): Promise<void> => {
    event.preventDefault();
    const name = title.value.trim();
    if (!name || making) return;
    // Sent once: a second click would make a second board, or be refused after the first was made.
    making = true;
    const sent = await sendTogether(boardFrom(state.live, board, ids, name).commands);
    making = false;
    if (sent === undefined) return;
    ask.close();
    speak(w.made(name, ids.length));
  };
  ask.replaceChildren(
    h(
      "form",
      { onsubmit: (event: Event) => void create(event) },
      h("h2", {}, w.heading(ids.length)),
      h("label", { class: "field" }, w.title, title),
      h("p", { class: "hint" }, w.says(findFormat(board.format)?.name[locale] ?? board.format)),
      h(
        "div",
        { class: "actions" },
        h("button", { type: "button", class: "quiet", onclick: () => ask.close() }, w.cancel),
        h("button", { type: "submit", class: "primary" }, w.create(ids.length)),
      ),
    ),
  );
  ask.showModal();
  title.focus();
  title.select();
}
