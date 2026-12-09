/**
 * The palette beside the board: the workshop's name or the board's own axes, the
 * question it asks, its kinds of card to add, and the way to the keys. Moved out of
 * main.ts (tidy-first for S344) to make room.
 */
import { boardPurpose, type Format, findFormat } from "../domain/formats.ts";
import { boardSheetWords, openBoardSheet } from "./board-sheet.ts";
import { kindSwatch } from "./boards.ts";
import { type Child, h } from "./dom.ts";
import { locale, t } from "./locale.ts";
import { workshopGuide } from "./workshop-guide.ts";

export interface PaletteModel {
  format: string | undefined;
  /** The question the board asks, where it asks its own. */
  purpose: string | undefined;
  /** A plan's axes, where the board names its own: the palette is called by them, not by the workshop. */
  axes: { x: string; y: string } | undefined;
  live: boolean;
  from: string | null;
  /** On a diagram, whether it is Snap: its cards stay where they are put (S344). Undefined off a diagram. */
  snap?: boolean;
  /** On a kanban with stories, whether it is folded: each story's tasks under it (T457). Undefined elsewhere. */
  folded?: boolean;
}

/** What the palette does when used: add a card of a kind, open the keys; its question, double-clicked, opens the sheet that changes it. */
export interface PaletteActs {
  add(type: string): void;
  keys(): void;
  snap(on: boolean): void;
  /** A kanban's tasks under their story, or in their order (T457). */
  fold(on: boolean): void;
}

export function paletteContent(m: PaletteModel, acts: PaletteActs): Child[] {
  const format = m.format ? findFormat(m.format) : undefined;
  if (!format) return [];
  // How to add and move is in the keys sheet; only a flow says what is not on screen: the card the next one links to.
  const how = format.layout === "graph" && m.from ? t.howGraphFrom(m.from) : undefined;
  return [
    // A plan whose axes the board renamed is called by them: a SWOT is no longer an Impact / Effort.
    h("h2", {}, m.axes ? `${m.axes.y} / ${m.axes.x}` : format.name[locale]),
    h(
      "p",
      {
        class: "purpose",
        title: m.live ? boardSheetWords.tip : undefined,
        ondblclick: m.live ? () => openBoardSheet("purpose") : undefined,
      },
      boardPurpose(format, { purpose: m.purpose }, locale),
    ),
    // A plan whose axes the board renamed is no longer the workshop its guide tells of.
    !m.axes && workshopGuide(format),
    typeList(format, m.live, acts),
    how && h("p", { class: "how" }, how),
    m.snap !== undefined && snapSwitch(m.snap, m.live, acts),
    m.folded !== undefined && foldSwitch(m.folded, m.live, acts),
    h(
      "button",
      {
        type: "button",
        class: "quiet keys-open",
        onclick: acts.keys,
      },
      t.withKey(t.shortcuts, "?"),
    ),
  ];
}

/** The kinds of card of the workshop, each a button that adds one. */
function typeList(format: Format, live: boolean, acts: PaletteActs): Child {
  return h(
    "ul",
    { class: "types" },
    // A message is added by its arrow, from its sender to its receiver (T584): alone, it would be drawn nowhere.
    ...format.types
      .filter((type) => !type.arrow)
      .map((type) =>
        h(
          "li",
          {},
          h(
            "button",
            {
              type: "button",
              class: "type",
              disabled: !live,
              title: `${t.add(type.label[locale])} · ${type.hint[locale]}`,
              onclick: () => acts.add(type.id),
            },
            h("span", kindSwatch(format, type), type.prefix),
            h("span", { class: "type-text" }, h("span", { class: "type-label" }, type.label[locale])),
          ),
        ),
      ),
  );
}

/** The switch of a diagram between Snap, its cards where they are put, and placed by its links. */
function snapSwitch(on: boolean, live: boolean, acts: PaletteActs): Child {
  return h(
    "button",
    {
      type: "button",
      class: "snap",
      "aria-pressed": String(on),
      disabled: !live,
      title: t.snap.tip,
      onclick: () => acts.snap(!on),
    },
    t.snap.name,
  );
}

/** The fold switch's words: messages.ts is at its ceiling. */
const FOLD = {
  en: { name: "Folded", tip: "Folded: each story with its tasks under it; off, the cards in their order" },
  fr: {
    name: "Replié",
    tip: "Replié : chaque story avec ses tâches dessous ; sinon, les cartes dans leur ordre",
  },
};

/** The switch of a kanban between folded, each story's tasks under it, and its plain order (T457). */
function foldSwitch(on: boolean, live: boolean, acts: PaletteActs): Child {
  const words = FOLD[locale];
  return h(
    "button",
    {
      type: "button",
      // Not `fold`: that is the folding button of a panel, too narrow for a word (T501).
      class: "snap fold-switch",
      "aria-pressed": String(on),
      disabled: !live,
      title: words.tip,
      onclick: () => acts.fold(!on),
    },
    words.name,
  );
}
