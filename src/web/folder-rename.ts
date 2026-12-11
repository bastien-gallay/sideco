/**
 * A folder renamed from the home page (S527, T699): its title, by a double click
 * or its Rename button, becomes a field. Enter renames every board of it at once,
 * or empties it, or joins it to a folder there already, each said under the field
 * before; Escape leaves it as it was. Leaving the field keeps a plain renaming
 * only: emptying or joining waits for Enter. One Undo takes it all back (T692),
 * offered beside what the page says, as the home page shows no board to undo on.
 * Its words live here, as messages.ts is at its ceiling.
 */
import { boardsIn, foldersOf, nearFolder, outcomeOf } from "../domain/folders.ts";
import type { Locale } from "../domain/i18n.ts";
import { h } from "./dom.ts";
import { locale } from "./locale.ts";
import { isLive, send, state } from "./store.ts";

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
/** Told once a folder is renamed: what the page says, and a board of it, to undo on. */
let renamed: (said: string, board: string) => void = () => {};

/** A folder's title over its row of tiles: its name and Rename, or the field that renames it. */
export function folderHeading(folder: string): HTMLElement {
  if (renaming?.folder === folder) {
    // Said again at each paint: the boards may have changed since the name was typed.
    tell(folder, renaming.field, renaming.hint);
    return h("div", { class: "board-folder is-renaming" }, renaming.field, renaming.hint);
  }
  return h(
    "h2",
    { class: "board-folder", "data-folder": folder },
    h("span", { class: "board-folder-name" }, folder),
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
    if (event.key === "Enter") void commit(true);
    else if (event.key === "Escape") close(folder);
    else return;
    event.preventDefault();
  });
  // Left for another place, it is sent or given up; moved by a repaint of the home page, it keeps the keyboard.
  field.addEventListener("blur", () =>
    setTimeout(() => {
      const at = document.activeElement;
      const repainted = field.isConnected && (!at || at === document.body || at === field);
      if (repainted && renaming?.field === field) field.focus();
      else void commit(false);
    }),
  );
  // The home page repaints as its boards change, not as a title becomes a field: the field takes its place here.
  document
    .querySelector(`.home h2.board-folder[data-folder="${CSS.escape(folder)}"]`)
    ?.replaceWith(folderHeading(folder));
  field.focus();
  field.select();
}

/** Under the field, what the name typed would do: empty, join, or nearly one there already. */
function tell(folder: string, field: HTMLInputElement, hint: HTMLElement): void {
  const to = field.value.trim();
  const boards = state.live.boards;
  const outcome = outcomeOf(foldersOf(boards), folder, to);
  const near = outcome === "plain" ? nearFolder(boards, to) : undefined;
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
 * Enter sends what the field says; leaving it sends a plain renaming only, and gives up an
 * emptying or a joining, which a slip of the keyboard must not do.
 */
async function commit(entered: boolean): Promise<void> {
  if (!renaming) return;
  const { folder, field } = renaming;
  const to = field.value.trim();
  const outcome = outcomeOf(foldersOf(state.live.boards), folder, to);
  if (outcome === "same" || (!entered && outcome !== "plain")) return close(folder);
  const board = boardsIn(state.live.boards, folder)[0]?.id;
  const n = boardsIn(state.live.boards, folder).length;
  renaming = undefined;
  const done = await send({ kind: "rename-folder", folder, to });
  focusOn(done ? to || undefined : folder, folder);
  if (done && board)
    renamed(to ? WORDS[locale].renamed(folder, to, n) : WORDS[locale].emptied(folder, n), board);
}

/** Leaves the field as it was; the keyboard back on the folder's Rename. */
function close(folder: string): void {
  if (renaming?.folder !== folder) return;
  renaming = undefined;
  focusOn(folder, folder);
}

/**
 * The title back in place of the field, then the keyboard on a folder's Rename once the home page has it,
 * renamed or not; a folder emptied, on its first board's tile.
 */
function focusOn(folder: string | undefined, from: string): void {
  document.querySelector(".home .board-folder.is-renaming")?.replaceWith(folderHeading(from));
  const mine = ++seeking;
  let frames = 30;
  const find = (): void => {
    // Another renaming since, or the keyboard taken elsewhere: this one looks no more.
    const lost = !document.activeElement || document.activeElement === document.body;
    if (mine !== seeking || renaming) return;
    const button = folder
      ? document.querySelector<HTMLButtonElement>(`button.folder-rename[data-folder="${CSS.escape(folder)}"]`)
      : null;
    if (button && lost) button.focus();
    else if (!button && frames-- > 0) requestAnimationFrame(find);
    else if (lost) document.querySelector<HTMLElement>(".home .board-tile")?.focus();
  };
  requestAnimationFrame(find);
}

/** The latest look for a Rename to give the keyboard to: an older one gives up. */
let seeking = 0;

/** A double click on a folder's title renames it too; `told` hears each renaming done. */
export function mountFolderRename(home: HTMLElement, told: (said: string, board: string) => void): void {
  renamed = told;
  home.addEventListener("dblclick", (event) => {
    const title = (event.target as Element).closest<HTMLElement>("h2.board-folder");
    if (title?.dataset.folder) open(title.dataset.folder);
  });
}
