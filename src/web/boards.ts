/**
 * The boards of the project, as the page offers them: the picker at the top,
 * the home page that shows them all (T90), first screen when there is none,
 * and the sheet that creates one. Its words live here, as messages.ts is at
 * its ceiling.
 */

import { freeBoardId } from "../domain/board-from.ts";
import { byFolder } from "../domain/folders.ts";
import { type ElementType, FORMATS, type Format, findFormat } from "../domain/formats.ts";
import type { Locale } from "../domain/i18n.ts";
import { isBoardId, slugify } from "../domain/ids.ts";
import { boardLink, HOME_LINK } from "../domain/links.ts";
import { SAMPLE_TITLE, sampleBoard } from "../domain/sample-board.ts";
import { type Board, findBoard, type Workspace } from "../domain/workspace.ts";
import { h, region } from "./dom.ts";
import { folderField, folderLabel } from "./folder-field.ts";
import { folderHeading } from "./folder-rename.ts";
import { pickBar, pickBox } from "./home-pick.ts";
import { locale, t } from "./locale.ts";
import "./file-links.ts";
import "./space-picker.ts";
import { discussions } from "./discussions.ts";
import { openNotes, pickerLabel } from "./picker-label.ts";
import { isLive, openBoard, send, state } from "./store.ts";
import { offer, templateOffers } from "./template-offer.ts";

interface Words {
  all: string;
  boards: string;
  /** The path at the top: the project, then the board (T526). */
  path: string;
  create: string;
  cards: (n: number) => string;
  waits: string;
}

const WORDS: Record<Locale, Words> = {
  en: {
    all: "Every board",
    boards: "Boards",
    path: "Where you are",
    create: "Start another",
    cards: (n) => `${n} ${n === 1 ? "card" : "cards"}`,
    waits: "Claude waits for you here",
  },
  fr: {
    all: "Tous les tableaux",
    boards: "Tableaux",
    path: "Où tu es",
    create: "En commencer un autre",
    cards: (n) => `${n} ${n === 1 ? "carte" : "cartes"}`,
    waits: "Claude t'attend ici",
  },
};
const words = WORDS[locale];

/** The sample board's offer (T529): in English for now, as the rest of the welcome; listed on T529 to translate. */
const SAMPLE = {
  button: "Try a sample board",
  says: "An event storming of ordering a coffee, whose notes say what to try.",
};

/** One board on the home page: what it is, how much is on it, and whether Claude waits there. */
export interface BoardTile {
  id: string;
  title: string;
  format: string;
  cards: number;
  notes: number;
  waits: boolean;
  /** The folder it is filed in (T520). */
  folder?: string;
}

export interface HomeModel {
  boards: BoardTile[];
  live: boolean;
  /** The folder whose name is being written, its field in place of its title (T699). */
  renaming?: string;
  /** The boards chosen to act on at once (S533). */
  chosen?: readonly string[];
}

export function boardTiles(ws: Workspace, waitingOn: string | undefined): BoardTile[] {
  return ws.boards.map((b: Board) => ({
    id: b.id,
    title: b.title,
    format: b.format,
    cards: b.elements.length,
    notes: discussions(b).length,
    waits: b.id === waitingOn,
    ...(b.folder ? { folder: b.folder } : {}),
  }));
}

/** The name, top left: a way back to every board. */
export const brand = h("a", { class: "brand", href: HOME_LINK, title: words.all }, "Sideco");

/** What the picker says of a board: no count of cards, so that a card added does not draw the list again. */
type PickerBoard = Pick<BoardTile, "id" | "title" | "format" | "notes" | "folder">;

export interface BoardPickerModel {
  /** Each board, its workshop, its folder, and how many open notes wait on it (T515, T520). */
  boards: PickerBoard[];
  current: string | undefined;
  live: boolean;
}

/** The board picker, top left. */
export const boardPicker = h("div", { class: "board-picker picker" });

/** Every board at a glance, and the workshops to start one: the first screen while there is none. */
export const home = h("div", { class: "home", hidden: true });

/** The sheets that create a board, and remove one. */
export const newBoardSheet = h("dialog", { class: "sheet new-board" });
export const removeSheet = h("dialog", { class: "sheet remove-board" });

/** How the path at the top is named for a screen reader (T526). */
export const pathSaid = words.path;

/**
 * The board shown, named as text with its open notes apart (T526); the native list lies over it, unseen, so the
 * keyboard, a screen reader and a phone keep the list they know. In the list, each board says its notes (T515).
 * Before its name, its workshop's colours, as on its home tile (T519); the list stays text.
 */
const paintPicker = region(boardPicker, (m: BoardPickerModel) => {
  const shown = m.boards.find((b) => b.id === m.current);
  return [
    shown !== undefined && swatches(shown.format),
    m.boards.length > 0 &&
      h("span", { class: "board-title picker-title", "aria-hidden": "true" }, shown?.title ?? words.all),
    shown !== undefined &&
      shown.notes > 0 &&
      h("span", { class: "notes-chip", title: openNotes(shown.notes, locale) }, String(shown.notes)),
    m.boards.length > 0 &&
      h(
        "select",
        {
          name: "board",
          "aria-label": t.boardShown,
          onchange: (event: Event) => {
            const id = (event.target as HTMLSelectElement).value;
            if (id) openBoard(id);
            else location.hash = HOME_LINK;
          },
        },
        h("option", { value: "", selected: m.current === undefined }, words.all),
        // The boards of no folder, then each folder as a group of the list (T520).
        ...byFolder(m.boards).flatMap(({ folder, boards }) => {
          const options = boards.map((b) =>
            h("option", { value: b.id, selected: b.id === m.current }, pickerLabel(b.title, b.notes, locale)),
          );
          return folder ? [h("optgroup", { label: folder }, ...options)] : options;
        }),
      ),
    // No board yet: creating one is the only thing to do, so it stays in sight.
    m.boards.length === 0 &&
      h("button", { type: "button", class: "quiet", onclick: () => openNewBoard() }, t.newBoardButton),
  ];
});

/** The picker drawn from the boards' tiles, but for what it shows: a card added does not draw the list again. */
export const paintBoardPicker = (m: Omit<BoardPickerModel, "boards"> & { boards: BoardTile[] }): void =>
  paintPicker({
    ...m,
    boards: m.boards.map(({ id, title, format, notes, folder }) => ({ id, title, format, notes, folder })),
  });

export const paintHome = region(home, (m: HomeModel) => {
  const formats = h(
    "div",
    { class: "formats" },
    ...FORMATS.map((format) => formatCard(format.id, () => openNewBoard(format.id), !m.live)),
  );
  if (m.boards.length === 0)
    return [
      h("h1", {}, t.emptyTitle),
      h("p", {}, t.emptyHint),
      sample(m.live),
      ...templateOffers(m.live),
      formats,
    ];
  return [
    h("h1", {}, words.boards),
    pickBar(),
    // A row of tiles for each folder, under its name (T520); each with its box, to choose it (S533).
    ...byFolder(m.boards).flatMap(({ folder, boards }) => [
      folder && folderHeading(folder),
      h(
        "ul",
        { class: "board-tiles" },
        ...boards.map((b) =>
          h(
            "li",
            { class: m.chosen?.includes(b.id) ? "is-chosen" : undefined },
            pickBox(b.id, b.title, m.chosen?.includes(b.id) === true),
            boardTile(b),
          ),
        ),
      ),
    ]),
    h("h2", {}, words.create),
    formats,
  ];
});

/** The sample board, made at the newcomer's click only: nothing is written to the project unasked (T529). */
const sample = (live: boolean): HTMLElement =>
  offer(SAMPLE.button, SAMPLE.says, live, () => {
    const id = freeBoardId(state.live, slugify(SAMPLE_TITLE));
    return { commands: sampleBoard(id), open: id };
  });

function boardTile(b: BoardTile): HTMLElement {
  const format = findFormat(b.format);
  const counts = [words.cards(b.cards), ...(b.notes > 0 ? [openNotes(b.notes, locale)] : [])].join(" · ");
  return h(
    "a",
    {
      class: "board-tile",
      "data-board": b.id,
      "data-focus": `board-tile:${b.id}`,
      href: isBoardId(b.id) ? boardLink(b.id) : undefined,
    },
    swatches(b.format),
    h("span", { class: "board-title" }, b.title),
    h("span", { class: "board-format" }, format?.name[locale] ?? b.format),
    h("span", { class: "board-counts" }, counts),
    b.waits && h("span", { class: "board-waits" }, words.waits),
  );
}

/** How the palette shows a kind: as its cards are drawn, a sticky, or an outline in the tone of the page's theme. */
export function kindSwatch(format: Format, type: ElementType): { class: string; style: string } {
  const shape = `swatch shape-${type.shape}`;
  return format.look
    ? {
        class: `${shape} is-outline`,
        style: `--tone-light:${type.fill};--tone-dark:${type.dark ?? type.fill}`,
      }
    : { class: shape, style: `background:${type.fill};color:${type.ink}` };
}

/** A workshop's colours: what tells an event storming from a kanban at a glance (T54), on its tile and in the picker (T519). */
export function swatches(formatId: string): HTMLElement {
  return h(
    "span",
    { class: "format-swatches", "aria-hidden": "true" },
    ...(findFormat(formatId)?.types ?? []).map((type) => h("span", { style: `background:${type.fill}` })),
  );
}

function formatCard(id: string, onPick: () => void, disabled = false): HTMLElement {
  const format = findFormat(id);
  return h(
    "button",
    { type: "button", class: "format", disabled, onclick: onPick },
    h("span", { class: "format-name" }, format?.name[locale] ?? id),
    h("span", { class: "format-purpose" }, format?.purpose[locale] ?? ""),
    swatches(id),
  );
}

/** The workshops a new board may be, `checked` the one chosen first. */
const formatChoices = (checked: string): HTMLElement[] =>
  FORMATS.map((format) =>
    h(
      "label",
      { class: "format choice" },
      h("input", { type: "radio", name: "format", value: format.id, checked: format.id === checked }),
      h("span", { class: "format-name" }, format.name[locale]),
      h("span", { class: "format-purpose" }, format.purpose[locale]),
    ),
  );

export function openNewBoard(formatId = "event-storming"): void {
  const title = h("input", {
    type: "text",
    name: "title",
    required: true,
    maxlength: 120,
    placeholder: t.titleExample,
    "aria-label": t.boardTitle,
  });
  // Filed in a folder from the start (T689): one of the project's, or a new one; left empty, in none.
  const folder = folderField(undefined, "new-board-folders");
  const create = async (event: Event): Promise<void> => {
    event.preventDefault();
    const format = new FormData(event.target as HTMLFormElement).get("format");
    const name = title.value.trim();
    const filed = folder.value.trim();
    if (!name || typeof format !== "string") return;
    const id = freeBoardId(state.live, slugify(name));
    const done = await send({
      kind: "create-board",
      board: id,
      title: name,
      format,
      ...(filed ? { folder: filed } : {}),
    });
    if (!done) return;
    newBoardSheet.close();
    openBoard(id);
  };
  newBoardSheet.replaceChildren(
    h(
      "form",
      { onsubmit: (event: Event) => void create(event) },
      h("h2", {}, t.newBoard),
      h("label", { class: "field" }, t.title, title),
      ...folderLabel(folder),
      h("fieldset", {}, h("legend", {}, t.workshop), ...formatChoices(formatId)),
      h(
        "div",
        { class: "actions" },
        h("button", { type: "button", class: "quiet", onclick: () => newBoardSheet.close() }, t.cancel),
        h("button", { type: "submit", class: "primary" }, t.create),
      ),
    ),
  );
  newBoardSheet.showModal();
  title.focus();
}

/**
 * Removing a board takes it from Claude too, so the page asks first, and the
 * answer that keeps the board has the focus. Once removed, `removed` offers to undo it.
 */
export function askToRemove(id: string, removed: (title: string) => void): void {
  const board = findBoard(state.live, id);
  if (!board || !isLive()) return;
  const keep = h("button", { type: "button", class: "quiet", onclick: () => removeSheet.close() }, t.cancel);
  const remove = async (): Promise<void> => {
    const done = await send({ kind: "remove-board", board: id });
    removeSheet.close();
    if (done) removed(board.title);
  };
  removeSheet.replaceChildren(
    h("h2", {}, t.removeBoardQuestion(board.title)),
    h("p", {}, t.removeBoardConsequence(board.elements.length)),
    h(
      "div",
      { class: "actions" },
      keep,
      h("button", { type: "button", class: "danger", onclick: () => void remove() }, t.remove),
    ),
  );
  removeSheet.showModal();
  keep.focus();
}
