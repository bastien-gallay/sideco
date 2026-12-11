/**
 * Boards chosen on the home page and acted on at once (S533, D89, T709): a box on each tile, or a click with
 * Cmd or Ctrl, Shift for a run, Space on a tile from the keyboard; Escape lets them go. A bar over the tiles
 * says how many and what may be done: put them in a folder, or remove them, asked first (T710); one command,
 * one Undo taking it back (D5).
 * Its words live here, as messages.ts is at its ceiling.
 */
import { byFolder } from "../domain/folders.ts";
import type { Locale } from "../domain/i18n.ts";
import { h } from "./dom.ts";
import { folderField, folderLabel } from "./folder-field.ts";
import { focusNext } from "./keep-focus.ts";
import { locale, t } from "./locale.ts";
import { closeOnClickBeside } from "./sheet-close.ts";
import { changed, isLive, send, state } from "./store.ts";

const WORDS: Record<
  Locale,
  {
    choose: (title: string) => string;
    chosen: (n: number) => string;
    file: string;
    clear: string;
    fileTitle: (n: number) => string;
    move: string;
    filed: (n: number, folder: string) => string;
    remove: string;
    removeTitle: (n: number) => string;
    more: (n: number) => string;
    removeSays: (boards: number, cards: number) => string;
    removed: (n: number) => string;
  }
> = {
  en: {
    choose: (title) => `Choose ${title}`,
    chosen: (n) => (n === 1 ? "1 board chosen" : `${n} boards chosen`),
    file: "Put in a folder…",
    clear: "Choose none",
    fileTitle: (n) => (n === 1 ? "Put 1 board in a folder" : `Put ${n} boards in a folder`),
    move: "Put there",
    filed: (n, folder) =>
      `${n === 1 ? "1 board" : `${n} boards`} ${folder ? `in the folder "${folder}"` : "in no folder"}`,
    remove: "Remove…",
    removeTitle: (n) => (n === 1 ? "Remove 1 board?" : `Remove ${n} boards?`),
    more: (n) => `and ${n} more`,
    removeSays: (boards, cards) =>
      boards === 1
        ? `${cards === 0 ? "It is empty." : `It holds ${cards === 1 ? "1 card" : `${cards} cards`}.`} It leaves the page, for you and for Claude. Undo brings it back.`
        : `${cards === 0 ? "They are empty." : `They hold ${cards === 1 ? "1 card" : `${cards} cards`}.`} They leave the page, for you and for Claude. One Undo brings them all back.`,
    removed: (n) => (n === 1 ? "1 board removed." : `${n} boards removed.`),
  },
  fr: {
    choose: (title) => `Choisir ${title}`,
    chosen: (n) => (n === 1 ? "1 tableau choisi" : `${n} tableaux choisis`),
    file: "Ranger dans un dossier…",
    clear: "N'en choisir aucun",
    fileTitle: (n) => (n === 1 ? "Ranger 1 tableau dans un dossier" : `Ranger ${n} tableaux dans un dossier`),
    move: "Ranger",
    filed: (n, folder) =>
      `${n === 1 ? "1 tableau" : `${n} tableaux`} ${folder ? `dans le dossier « ${folder} »` : "sans dossier"}`,
    remove: "Supprimer…",
    removeTitle: (n) => (n === 1 ? "Supprimer 1 tableau ?" : `Supprimer ${n} tableaux ?`),
    more: (n) => `et ${n} autres`,
    removeSays: (boards, cards) =>
      boards === 1
        ? `${cards === 0 ? "Il est vide." : `Il contient ${cards === 1 ? "1 carte" : `${cards} cartes`}.`} Il quitte la page, pour toi comme pour Claude. Annuler le fait revenir.`
        : `${cards === 0 ? "Ils sont vides." : `Ils contiennent ${cards === 1 ? "1 carte" : `${cards} cartes`}.`} Ils quittent la page, pour toi comme pour Claude. Un seul Annuler les fait tous revenir.`,
    removed: (n) => (n === 1 ? "1 tableau supprimé." : `${n} tableaux supprimés.`),
  },
};

/** The boards chosen, in the order they were; the last one is where a Shift click's run starts. */
let chosen: string[] = [];
/** Told once boards are filed or removed: what the page says, and the boards, to undo on one of them. */
let told: (said: string, boards: readonly string[]) => void = () => {};

/** The boards chosen that are still there, for the home page's model: one removed meanwhile is let go. */
export function chosenIn(boards: readonly { id: string }[]): string[] {
  chosen = chosen.filter((id) => boards.some((b) => b.id === id));
  return chosen;
}

function toggle(id: string): void {
  chosen = chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id];
  changed();
}

/** The tiles from the last one chosen to `id`, in the home page's order, all chosen. */
function run(id: string): void {
  const anchor = chosen.at(-1);
  if (anchor === undefined) {
    toggle(id);
    return;
  }
  const ids = byFolder(state.live.boards).flatMap(({ boards }) => boards.map((b) => b.id));
  const [from = 0, to = 0] = [ids.indexOf(anchor), ids.indexOf(id)].sort((a, b) => a - b);
  const span = ids.slice(from, to + 1);
  chosen = [...chosen.filter((c) => !span.includes(c)), ...span.filter((c) => c !== id), id];
  changed();
}

function clear(): void {
  if (chosen.length === 0) return;
  chosen = [];
  changed();
}

/** The box on a tile, for the pointer: the keyboard chooses the tile itself by Space, one stop a tile as before. */
export function pickBox(id: string, title: string, checked: boolean): HTMLElement | false {
  return (
    isLive() &&
    h("input", {
      type: "checkbox",
      class: "board-pick",
      tabindex: -1,
      "aria-label": WORDS[locale].choose(title),
      checked,
      onchange: () => toggle(id),
    })
  );
}

/** Over the tiles while any is chosen: how many, and what may be done with them. */
export function pickBar(): HTMLElement | false {
  const words = WORDS[locale];
  return (
    chosen.length > 0 &&
    isLive() &&
    h(
      "div",
      { class: "board-pick-bar", role: "toolbar", "aria-label": words.chosen(chosen.length) },
      h("span", { class: "board-pick-count", "aria-live": "polite" }, words.chosen(chosen.length)),
      h("button", { type: "button", "data-focus": "board-pick-file", onclick: openFileSheet }, words.file),
      h("button", { type: "button", class: "danger", onclick: openRemoveSheet }, words.remove),
      h("button", { type: "button", class: "quiet", onclick: clear }, words.clear),
    )
  );
}

export const fileSheet = h("dialog", { class: "sheet file-boards" });
closeOnClickBeside(fileSheet);

/** Asked first, the answer that keeps them with the keyboard, as for one board (askToRemove): the titles, the cards. */
export const removeBoardsSheet = h("dialog", { class: "sheet remove-boards" });
closeOnClickBeside(removeBoardsSheet);

const SHOWN = 5;

function openRemoveSheet(): void {
  const boards = state.live.boards.filter((b) => chosen.includes(b.id));
  const words = WORDS[locale];
  const titles = boards.slice(0, SHOWN).map((b) => h("li", {}, b.title));
  const rest = boards.length - SHOWN;
  const keep = h(
    "button",
    { type: "button", class: "quiet", onclick: () => removeBoardsSheet.close() },
    t.cancel,
  );
  const remove = async (): Promise<void> => {
    const ids = boards.map((b) => b.id);
    const done = await send({ kind: "remove-boards", boards: ids });
    removeBoardsSheet.close();
    if (!done) return;
    chosen = [];
    changed();
    told(words.removed(ids.length), ids);
  };
  removeBoardsSheet.replaceChildren(
    h("h2", {}, words.removeTitle(boards.length)),
    h("ul", { class: "remove-boards-list" }, ...titles, rest > 0 && h("li", {}, words.more(rest))),
    h(
      "p",
      {},
      words.removeSays(
        boards.length,
        boards.reduce((n, b) => n + b.elements.length, 0),
      ),
    ),
    h(
      "div",
      { class: "actions" },
      keep,
      h("button", { type: "button", class: "danger", onclick: () => void remove() }, t.remove),
    ),
  );
  removeBoardsSheet.showModal();
  keep.focus();
}

/** Their folder, the one they share if they share one, written or chosen; empty, in none. */
function openFileSheet(): void {
  const boards = [...chosen];
  const words = WORDS[locale];
  const shared = [...new Set(boards.map((id) => state.live.boards.find((b) => b.id === id)?.folder ?? ""))];
  const field = folderField(shared.length === 1 ? shared[0] : undefined, "file-boards-folders");
  const submit = async (event: Event): Promise<void> => {
    event.preventDefault();
    const folder = field.value.trim();
    const done = await send({ kind: "file-boards", boards, folder });
    if (!done) return;
    fileSheet.close();
    chosen = [];
    focusNext(`board-tile:${boards[0]}`);
    changed();
    told(words.filed(boards.length, folder), boards);
  };
  fileSheet.replaceChildren(
    h(
      "form",
      { onsubmit: (event: Event) => void submit(event) },
      h("h2", {}, words.fileTitle(boards.length)),
      ...folderLabel(field),
      h(
        "div",
        { class: "actions" },
        h("button", { type: "button", class: "quiet", onclick: () => fileSheet.close() }, t.cancel),
        h("button", { type: "submit", class: "primary" }, words.move),
      ),
    ),
  );
  fileSheet.showModal();
  field.focus();
}

/**
 * On the home page: Cmd or Ctrl and a click choose a tile, Shift a run; Space on a tile chooses it, as on a
 * card, where it scrolled the page; Escape lets them go. `then` hears each filing done.
 */
export function mountHomePick(home: HTMLElement, then: typeof told): void {
  told = then;
  home.addEventListener("click", (event) => {
    const tile = (event.target as Element).closest<HTMLElement>("a.board-tile");
    const id = tile?.dataset.board;
    if (!id || !isLive() || !(event.metaKey || event.ctrlKey || event.shiftKey)) return;
    event.preventDefault();
    if (event.shiftKey) run(id);
    else toggle(id);
  });
  home.addEventListener("keydown", (event) => {
    const tile = (event.target as Element).closest<HTMLElement>("a.board-tile");
    // A field's own Escape, a folder's renaming given up, is the field's: the boards stay chosen.
    if (event.defaultPrevented) return;
    if (event.key === "Escape" && chosen.length > 0) {
      event.preventDefault();
      clear();
    } else if (event.key === " " && tile?.dataset.board && isLive()) {
      event.preventDefault();
      toggle(tile.dataset.board);
    }
  });
}
