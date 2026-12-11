/**
 * The field that files a board in a folder (T520): typed, or taken from those the
 * project's boards already carry. The sheet of a board uses it, and so may any
 * form that makes or files one. Its words live here, as messages.ts is at its ceiling.
 */
import { foldersOf, nearFolder } from "../domain/folders.ts";
import type { Locale } from "../domain/i18n.ts";
import { h } from "./dom.ts";
import { locale } from "./locale.ts";
import { state } from "./store.ts";

const WORDS: Record<Locale, { folder: string; folderHint: string; near: (there: string) => string }> = {
  en: {
    folder: "Folder",
    folderHint: "Boards of one folder are listed together. Left empty, the board is in none.",
    near: (there) => `A new folder, but "${there}" is there already: the same one?`,
  },
  fr: {
    folder: "Dossier",
    folderHint:
      "Les tableaux d'un même dossier sont listés ensemble. Laissé vide, le tableau n'est dans aucun.",
    near: (there) => `Un nouveau dossier, mais « ${there} » existe déjà : le même ?`,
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

/**
 * The field under its name, with the folders it offers, and what it does under it; a name that nearly is
 * one there already (T688), by its case, its spaces or its accents, is said there as it is typed.
 */
export function folderLabel(field: HTMLInputElement): HTMLElement[] {
  const hint = h("p", { class: "hint", "aria-live": "polite" }, WORDS[locale].folderHint);
  field.addEventListener("input", () => {
    const near = nearFolder(state.live.boards, field.value.trim());
    hint.classList.toggle("is-warning", near !== undefined);
    hint.textContent = near === undefined ? WORDS[locale].folderHint : WORDS[locale].near(near);
  });
  const list = folderChoices(field.getAttribute("list") ?? "");
  return [h("label", { class: "field" }, WORDS[locale].folder, field, list), hint];
}
