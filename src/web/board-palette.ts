/**
 * The boards' palette (T536), on a computer: the board's title clicked, or B then B, opens a field and the boards of
 * the project under it, kept as the reader types, then one line for each other project. The arrows choose, Enter
 * goes, Escape closes. The native list stays under the title for a phone, a screen reader and the keyboard (T526).
 */

import { matchBoards } from "../domain/board-match.ts";
import { byFolder } from "../domain/folders.ts";
import { findFormat } from "../domain/formats.ts";
import type { Locale } from "../domain/i18n.ts";
import { spaceChoices, spaceOf } from "../domain/links.ts";
import { boardPicker, swatches } from "./boards.ts";
import { handOnSwitch } from "./card-node.ts";
import { discussions } from "./discussions.ts";
import { h } from "./dom.ts";
import { locale } from "./locale.ts";
import { openNotes } from "./picker-label.ts";
import { closeOnClickBeside } from "./sheet-close.ts";
import { knownSpaces } from "./space-picker.ts";
import { openBoard, state } from "./store.ts";

const WORDS: Record<Locale, { label: string; typed: string; projects: string; none: string }> = {
  en: {
    label: "Go to a board",
    typed: "A board, a workshop",
    projects: "Other projects",
    none: "No board matches",
  },
  fr: {
    label: "Aller à un tableau",
    typed: "Un tableau, un atelier",
    projects: "Autres projets",
    none: "Aucun tableau ne correspond",
  },
};
const words = WORDS[locale];

/** A computer's pointer, on a screen wide enough for a list beside the board: the palette's place. */
export const paletteFits = (): boolean => matchMedia("(any-pointer: fine) and (min-width: 48rem)").matches;

/** One choice of the palette: a board of the project or another project, drawn once a palette is opened. */
interface Line {
  id: string;
  title: string;
  workshop: string;
  current: boolean;
  folder?: string;
  go: () => void;
  item: HTMLElement;
}

export const boardPalette = h("dialog", { class: "sheet board-palette", "aria-label": words.label });
closeOnClickBeside(boardPalette);

function boardLine(board: (typeof state.live.boards)[number]): Line {
  const workshop = findFormat(board.format)?.name[locale] ?? board.format;
  const notes = discussions(board).length;
  const current = board.id === state.boardId;
  return {
    id: board.id,
    title: board.title,
    workshop,
    current,
    ...(board.folder ? { folder: board.folder } : {}),
    // The keyboard then goes to a card of the board chosen, as from the native list (T452).
    // A board removed while the palette was open is no longer gone to.
    go: () => {
      if (current || !state.live.boards.some((shown) => shown.id === board.id)) return;
      handOnSwitch();
      openBoard(board.id);
    },
    item: h(
      "li",
      { role: "option", "aria-current": current ? "true" : undefined },
      swatches(board.format),
      h("span", { class: "palette-title" }, board.title),
      h("span", { class: "palette-workshop" }, workshop),
      notes > 0 && h("span", { class: "notes-chip", title: openNotes(notes, locale) }, String(notes)),
    ),
  };
}

function projectLine(project: { id: string; name: string }): Line {
  return {
    id: project.id,
    title: project.name,
    workshop: "",
    current: false,
    go: () => location.assign(`/w/${project.id}/`),
    item: h("li", { role: "option" }, h("span", { class: "palette-title" }, project.name)),
  };
}

/** The palette's list: the lines kept for what is typed, the boards then the other projects, and the one chosen. */
class Choices {
  readonly list = h("ul", { id: "board-palette-list", role: "listbox", "aria-label": words.label });
  projects: Line[] = [];
  private shown: Line[] = [];
  /** Unset until the first paint, which chooses the board shown: Enter alone stays, an arrow goes to its neighbour. */
  private chosen = -1;

  constructor(
    private readonly field: HTMLInputElement,
    private readonly boards: Line[],
  ) {}

  /** The lines kept for what is typed, by the same rule for boards and projects. */
  keep(): void {
    // With nothing typed, the boards by folder, as the native list groups them (T520); typed, the best match
    // first. The arrows follow the order shown.
    const matched = matchBoards(this.boards, this.field.value);
    const shelves = this.field.value.trim() === "" ? byFolder(matched) : [{ folder: "", boards: matched }];
    const kept = shelves.flatMap((shelf) => shelf.boards);
    const elsewhere = matchBoards(this.projects, this.field.value);
    this.shown = [...kept, ...elsewhere];
    this.shown.forEach((line, index) => {
      line.item.id = `palette-${index}`;
      line.item.setAttribute("aria-selected", "false");
      line.item.onmousedown = (event) => event.preventDefault();
      line.item.onclick = () => this.pick(line);
    });
    this.list.replaceChildren(
      ...shelves.flatMap(({ folder, boards }) => [
        ...(folder ? [h("li", { class: "palette-group", role: "presentation" }, folder)] : []),
        ...boards.map((line) => line.item),
      ]),
      ...(kept.length === 0 && this.field.value.trim() !== ""
        ? [h("li", { class: "palette-none", role: "presentation" }, words.none)]
        : []),
      ...(elsewhere.length > 0
        ? [h("li", { class: "palette-group", role: "presentation" }, words.projects)]
        : []),
      ...elsewhere.map((line) => line.item),
    );
    if (this.chosen < 0)
      this.chosen = Math.max(
        this.shown.findIndex((line) => line.current),
        0,
      );
    this.choose(Math.min(this.chosen, Math.max(this.shown.length - 1, 0)));
  }

  /** Only the choice moves: the arrows redraw nothing. */
  choose(index: number): void {
    this.shown[this.chosen]?.item.setAttribute("aria-selected", "false");
    this.chosen = index;
    const line = this.shown[index];
    line?.item.setAttribute("aria-selected", "true");
    line?.item.scrollIntoView({ block: "nearest" });
    this.field.setAttribute("aria-activedescendant", line ? line.item.id : "");
  }

  /** An arrow, Enter, or a letter typed: what the field's keys do. */
  key(event: KeyboardEvent): void {
    // The Enter that ends a composition is the input method's; Escape closes the palette, and the board, beneath,
    // keeps its card chosen and its link drawn.
    if (event.isComposing) return;
    if (event.key === "Escape") return void event.stopPropagation();
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    const count = this.shown.length;
    if (step !== 0 && count > 0) {
      event.preventDefault();
      this.choose((this.chosen + step + count) % count);
    } else if (event.key === "Enter") {
      event.preventDefault();
      this.pick(this.shown[this.chosen]);
    }
  }

  typed(): void {
    this.chosen = 0;
    this.keep();
  }

  private pick(line: Line | undefined): void {
    if (!line) return;
    boardPalette.close();
    line.go();
  }
}

export function openBoardPalette(): void {
  const field = h("input", {
    type: "text",
    role: "combobox",
    "aria-expanded": "true",
    "aria-controls": "board-palette-list",
    "aria-autocomplete": "list",
    "aria-label": words.label,
    placeholder: words.typed,
    autocomplete: "off",
  });
  const choices = new Choices(field, state.live.boards.map(boardLine));
  field.addEventListener("input", () => choices.typed());
  field.addEventListener("keydown", (event) => choices.key(event));
  boardPalette.replaceChildren(field, choices.list);
  choices.keep();
  if (!boardPalette.isConnected) document.body.append(boardPalette);
  boardPalette.showModal();
  field.focus();
  // The other projects come when the companion has said which: the palette does not wait for them.
  // A page outside a project's address lists none: it could not tell its own from the others.
  const here = spaceOf(location.pathname);
  if (!here) return;
  void knownSpaces().then((spaces) => {
    choices.projects = spaceChoices(spaces)
      .filter((space) => space.id !== here)
      .map(projectLine);
    if (boardPalette.open && choices.projects.length > 0) choices.keep();
  });
}

/**
 * The title clicked with a mouse, on a computer: the palette, not the native list that lies over it. A finger on a
 * touch screen, or a Control-click for a menu, keeps the native list.
 */
let byMouse = false;
boardPicker.addEventListener("pointerdown", (event) => {
  byMouse = event.pointerType === "mouse";
});
boardPicker.addEventListener("mousedown", (event) => {
  const plain = event.button === 0 && !event.ctrlKey && !event.metaKey;
  if (!(event.target instanceof HTMLSelectElement) || !plain || !byMouse || !paletteFits()) return;
  event.preventDefault();
  openBoardPalette();
});
