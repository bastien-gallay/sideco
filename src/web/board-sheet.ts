/**
 * The sheet that changes what a board is called and the question it asks
 * (T289, T290): what `sideco retitle` and `sideco purpose` do, from the page.
 * It opens from the board's menu, or at the question when the palette's is
 * double-clicked. Its words live here, as messages.ts is at its ceiling.
 */
import { foldersOf } from "../domain/folders.ts";
import { findFormat } from "../domain/formats.ts";
import type { Locale } from "../domain/i18n.ts";
import { type Board, findBoard } from "../domain/workspace.ts";
import { changes } from "./board-changes.ts";
import { h } from "./dom.ts";
import { locale, t } from "./locale.ts";
import { isLive, send, state } from "./store.ts";

const WORDS: Record<
  Locale,
  {
    item: string;
    tip: string;
    heading: string;
    question: string;
    hint: string;
    folder: string;
    folderHint: string;
    save: string;
  }
> = {
  en: {
    item: "Title, question and folder…",
    tip: "Double-click to change the question",
    heading: "This board",
    question: "Question it asks",
    hint: "Left empty, the board asks its workshop's question again.",
    folder: "Folder",
    folderHint: "Boards of one folder are listed together. Left empty, the board is in none.",
    save: "Save",
  },
  fr: {
    item: "Titre, question et dossier…",
    tip: "Double-clic pour changer la question",
    heading: "Ce tableau",
    question: "Question qu'il pose",
    hint: "Laissée vide, le tableau reprend la question de son atelier.",
    folder: "Dossier",
    folderHint:
      "Les tableaux d'un même dossier sont listés ensemble. Laissé vide, le tableau n'est dans aucun.",
    save: "Enregistrer",
  },
};

export const boardSheetWords = WORDS[locale];

export const boardSheet = h("dialog", { class: "sheet board-sheet" });

/** The question the board asks, its workshop's shown while it is empty. */
const questionField = (board: Board): HTMLTextAreaElement =>
  h(
    "textarea",
    {
      name: "purpose",
      class: "board-question",
      rows: 2,
      maxlength: 120,
      placeholder: findFormat(board.format)?.purpose[locale] ?? "",
    },
    board.purpose ?? "",
  );

/** The board's folder (T520), typed or taken from those the project's boards already carry. */
const folderField = (folder: string | undefined): HTMLInputElement =>
  h("input", {
    type: "text",
    name: "folder",
    list: "board-folders",
    maxlength: 120,
    autocomplete: "off",
    value: folder ?? "",
  });
const folderChoices = (): HTMLElement =>
  h(
    "datalist",
    { id: "board-folders" },
    ...foldersOf(state.live.boards).map((name) => h("option", { value: name })),
  );

/** Opens the sheet of the board in view, or of board `id`: the cursor in its title or in its question. */
export function openBoardSheet(at: "title" | "purpose", id = state.boardId): void {
  const board = id ? findBoard(state.live, id) : undefined;
  if (!board || !isLive()) return;
  const words = WORDS[locale];
  const title = h("input", {
    type: "text",
    name: "title",
    required: true,
    maxlength: 120,
    value: board.title,
  });
  const purpose = questionField(board);
  const folder = folderField(board.folder);
  const save = async (event: Event): Promise<void> => {
    event.preventDefault();
    const commands = changes(board, title.value.trim(), purpose.value.trim(), folder.value.trim());
    if (commands.length > 0 && !(await send(...commands))) return;
    boardSheet.close();
  };
  boardSheet.replaceChildren(
    h(
      "form",
      { onsubmit: (event: Event) => void save(event) },
      h("h2", {}, words.heading),
      h("label", { class: "field" }, t.title, title),
      h("label", { class: "field" }, words.question, purpose),
      h("p", { class: "hint" }, words.hint),
      h("label", { class: "field" }, words.folder, folder, folderChoices()),
      h("p", { class: "hint" }, words.folderHint),
      h(
        "div",
        { class: "actions" },
        h("button", { type: "button", class: "quiet", onclick: () => boardSheet.close() }, t.cancel),
        h("button", { type: "submit", class: "primary" }, words.save),
      ),
    ),
  );
  // The sheet puts itself in the page the first time it opens: main.ts is at its ceiling.
  if (!boardSheet.isConnected) document.body.append(boardSheet);
  boardSheet.showModal();
  (at === "purpose" ? purpose : title).focus();
}
