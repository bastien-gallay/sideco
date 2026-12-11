/**
 * The field that files a board in a folder (T520): typed, or taken from those the
 * project's boards already carry. The sheet of a board uses it, and so may any
 * form that makes or files one. Its words live here, as messages.ts is at its ceiling.
 */
import { foldersOf } from "../domain/folders.ts";
import type { Locale } from "../domain/i18n.ts";
import { h } from "./dom.ts";
import { locale } from "./locale.ts";
import { state } from "./store.ts";

const WORDS: Record<Locale, { folder: string; folderHint: string }> = {
  en: {
    folder: "Folder",
    folderHint: "Boards of one folder are listed together. Left empty, the board is in none.",
  },
  fr: {
    folder: "Dossier",
    folderHint:
      "Les tableaux d'un même dossier sont listés ensemble. Laissé vide, le tableau n'est dans aucun.",
  },
};

/** The folder's field, `folder` in it, offered the folders of the list `list`. */
export const folderField = (folder: string | undefined, list: string): HTMLInputElement =>
  h("input", {
    type: "text",
    name: "folder",
    list,
    maxlength: 120,
    autocomplete: "off",
    value: folder ?? "",
  });

/** The folders the project's boards carry, as the list `list` a folder's field offers. */
const folderChoices = (list: string): HTMLElement =>
  h("datalist", { id: list }, ...foldersOf(state.live.boards).map((name) => h("option", { value: name })));

/** The field under its name, with the folders it offers, and what it does under it. */
export const folderLabel = (field: HTMLInputElement): HTMLElement[] => [
  h(
    "label",
    { class: "field" },
    WORDS[locale].folder,
    field,
    folderChoices(field.getAttribute("list") ?? ""),
  ),
  h("p", { class: "hint" }, WORDS[locale].folderHint),
];
