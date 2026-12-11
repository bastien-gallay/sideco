/**
 * A folder renamed from the home page (S527, T699): its title, by a double click
 * or its Rename button, becomes a field. Enter renames every board of it at once,
 * or empties it, or joins it to a folder there already, each said under the field
 * before; Escape leaves it as it was. Leaving the field keeps a plain renaming
 * only: emptying or joining waits for Enter. One Undo takes it all back (T692),
 * offered beside what the page says, as the home page shows no board to undo on.
 * Its words live here, as messages.ts is at its ceiling.
 */
import { boardsIn, type Filed, foldersOf, nearFolder, outcomeOf } from "../domain/folders.ts";
import type { Locale } from "../domain/i18n.ts";
import { h } from "./dom.ts";
import { focusNext } from "./keep-focus.ts";
import { locale } from "./locale.ts";
import { changed, isLive, send, state } from "./store.ts";

const WORDS: Record<
  Locale,
  {
    rename: (folder: string) => string;
    field: (folder: string) => string;
    empties: (n: number) => string;
    joins: (folder: string) => string;
    near: (folder: string) => string;
    renamed: (from: string, to: string, n: number) => string;
    emptied: (from: string, n: number) => string;
  }
> = {
  en: {
    rename: (folder) => `Rename the folder ${folder}`,
    field: (folder) => `New name of the folder ${folder}`,
    empties: (n) =>
      `Empty: its ${n === 1 ? "board leaves" : `${n} boards leave`} the folder. Enter to confirm.`,
    joins: (folder) => `Joins the folder "${folder}": the two are one. Enter to confirm.`,
    near: (folder) => `A new name, but "${folder}" is there already: the same one?`,
    renamed: (from, to, n) => `Folder "${from}" renamed "${to}": ${n === 1 ? "1 board" : `${n} boards`}`,
    emptied: (from, n) => `Folder "${from}" emptied: ${n === 1 ? "1 board" : `${n} boards`} in none`,
  },
  fr: {
    rename: (folder) => `Renommer le dossier ${folder}`,
    field: (folder) => `Nouveau nom du dossier ${folder}`,
    empties: (n) =>
      `Vide : ${n === 1 ? "son tableau sort" : `ses ${n} tableaux sortent`} du dossier. Entrée pour confirmer.`,
    joins: (folder) =>
      `Rejoint le dossier « ${folder} » : les deux n'en font plus qu'un. Entrée pour confirmer.`,
    near: (folder) => `Un nouveau nom, mais « ${folder} » existe déjà : le même ?`,
    renamed: (from, to, n) =>
      `Dossier « ${from} » renommé « ${to} » : ${n === 1 ? "1 tableau" : `${n} tableaux`}`,
    emptied: (from, n) =>
      `Dossier « ${from} » vidé : ${n === 1 ? "1 tableau" : `${n} tableaux`} sans dossier`,
  },
};

/** The folder whose name is being written, and its field: kept through a repaint of the home page. */
let renaming: { folder: string; field: HTMLInputElement; hint: HTMLElement } | undefined;
/** Told once a folder is renamed: what the page says, and the boards it moved, to undo on one of them. */
let renamed: (said: string, boards: readonly string[]) => void = () => {};

/** A folder's title over its row of tiles: its name and Rename, or the field that renames it. */
export function folderHeading(folder: string): HTMLElement {
  if (renaming?.folder === folder) {
    // Said again at each paint: the boards may have changed since the name was typed.
    tell(folder, renaming.field, renaming.hint);
    return h("div", { class: "board-folder is-renaming" }, renaming.field, renaming.hint);
  }
  // The heading holds the name alone; Rename beside it.
  return h(
    "div",
    { class: "board-folder-head" },
    h("h2", { class: "board-folder", "data-folder": folder }, folder),
    isLive() &&
      h(
        "button",
        {
          type: "button",
          class: "folder-rename quiet",
          "data-folder": folder,
          "data-focus": `folder-rename:${folder}`,
          "aria-label": WORDS[locale].rename(folder),
          title: WORDS[locale].rename(folder),
          onclick: () => open(folder),
        },
        "✎",
      ),
  );
}

/** The folder being renamed, for the home page's model; dropped once that folder is gone, renamed elsewhere. */
export function renamingIn(boards: readonly Filed[]): string | undefined {
  if (renaming && !foldersOf(boards).includes(renaming.folder)) renaming = undefined;
  return renaming?.folder;
}

/** The field opens in place of the title, its name in it, chosen. */
function open(folder: string): void {
  // Once only: a second press while its field is open leaves it as it is.
  if (!isLive() || renaming) return;
  const field = h("input", {
    type: "text",
    class: "folder-rename-field",
    "data-focus": "folder-rename-field",
    maxlength: 120,
    "aria-label": WORDS[locale].field(folder),
    value: folder,
  });
  const hint = h("p", { class: "hint", "aria-live": "polite" });
  renaming = { folder, field, hint };
  field.addEventListener("input", () => tell(folder, field, hint));
  field.addEventListener("keydown", (event) => {
    // Enter or Escape that ends a composition (an IME) is the composition's, not the field's.
    if (event.isComposing) return;
    if (event.key === "Enter") void commit(true);
    else if (event.key === "Escape") close(folder);
    else return;
    event.preventDefault();
  });
  field.addEventListener("focus", () => field.select(), { once: true });
  // A repaint of the home page gives the keyboard back to the field at once (keep-focus.ts): left otherwise, it is left.
  field.addEventListener("blur", () =>
    setTimeout(() => {
      if (renaming?.field === field && document.activeElement !== field) void commit(false);
    }),
  );
  focusNext("folder-rename-field");
  changed();
}

/** Under the field, what the name typed would do: empty, join, or nearly one there already but itself. */
function tell(folder: string, field: HTMLInputElement, hint: HTMLElement): void {
  const to = field.value.trim();
  const boards = state.live.boards;
  const outcome = outcomeOf(foldersOf(boards), folder, to);
  const others = boards.filter((b) => b.folder !== folder);
  const near = outcome === "plain" ? nearFolder(others, to) : undefined;
  const words = WORDS[locale];
  hint.textContent =
    outcome === "empties"
      ? words.empties(boardsIn(boards, folder).length)
      : outcome === "joins"
        ? words.joins(to)
        : near
          ? words.near(near)
          : "";
  hint.classList.toggle("is-warning", hint.textContent !== "");
}

/**
 * Enter sends what the field says, kept open with it if refused; leaving it sends a plain renaming only,
 * and gives up an emptying or a joining, which a slip of the keyboard must not do.
 */
async function commit(entered: boolean): Promise<void> {
  if (!renaming || sending) return;
  const { folder, field } = renaming;
  const to = field.value.trim();
  const outcome = outcomeOf(foldersOf(state.live.boards), folder, to);
  if (outcome === "same" || (!entered && outcome !== "plain")) return close(folder);
  const boards = boardsIn(state.live.boards, folder).map((b) => b.id);
  if (!entered) renaming = undefined;
  sending = true;
  const done = await send({ kind: "rename-folder", folder, to }).finally(() => {
    sending = false;
  });
  if (!done) return;
  renaming = undefined;
  // The keyboard on the folder's Rename under its new name; emptied, on its first board.
  focusNext(to ? `folder-rename:${to}` : `board-tile:${boards[0]}`);
  changed();
  const words = WORDS[locale];
  renamed(to ? words.renamed(folder, to, boards.length) : words.emptied(folder, boards.length), boards);
}

/** A renaming on its way: Enter again, or the field left meanwhile, sends it no twice. */
let sending = false;

/** Leaves the field as it was; the keyboard back on the folder's Rename. */
function close(folder: string): void {
  if (renaming?.folder !== folder) return;
  renaming = undefined;
  focusNext(`folder-rename:${folder}`);
  changed();
}

/** A double click on a folder's title renames it too; `told` hears each renaming done, with the boards it moved. */
export function mountFolderRename(home: HTMLElement, told: typeof renamed): void {
  renamed = told;
  home.addEventListener("dblclick", (event) => {
    const title = (event.target as Element).closest<HTMLElement>("h2.board-folder");
    if (title?.dataset.folder) open(title.dataset.folder);
  });
}
