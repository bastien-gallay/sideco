/**
 * The Notes tab read at a glance (T516): one line per discussion, the one being read
 * open under it, and the filters that keep those waiting for the reader in front.
 * Apart from notes-panel.ts, which draws a discussion open, and from messages.ts,
 * which is at its ceiling.
 */
import type { Locale } from "../domain/i18n.ts";
import type { Discussion } from "./discussions.ts";
import { h } from "./dom.ts";
import { locale, t } from "./locale.ts";
import { noteWhen } from "./note-when.ts";
import { DOES, nameOf } from "./person.ts";
import { readerNow } from "./reader.ts";

/** Which discussions the list shows: those waiting for the reader, for Claude, or all of them. */
export type NotesFilter = "you" | "claude" | "all";

const FILTERS: NotesFilter[] = ["you", "claude", "all"];

interface LineWords {
  filters: Record<NotesFilter, string>;
  filtersSaid: string;
  waits: Record<"you" | "claude", string>;
  /** To a guest, what waits for the owner is the owner's (T477). */
  owners: (owner: string, unnamed: boolean) => string;
}

const WORDS: Record<Locale, LineWords> = {
  en: {
    filters: { you: "For you", claude: "For Claude", all: "All" },
    filtersSaid: "Show the notes",
    waits: { you: "For you", claude: "For Claude" },
    owners: (owner, unnamed) => (unnamed ? "For the owner" : `For ${owner}`),
  },
  fr: {
    filters: { you: "À toi", claude: "À Claude", all: "Toutes" },
    filtersSaid: "Montrer les notes",
    waits: { you: "À toi", claude: "À Claude" },
    owners: (owner, unnamed) => (unnamed ? "Au propriétaire" : `À ${owner}`),
  },
};

/** Who a discussion waits for, as this reader says it: "For you", or to a guest, the owner. */
function waitsSaid(waits: NotesFilter): string {
  const words = WORDS[locale];
  if (waits === "all") return words.filters.all;
  if (waits === "claude") return words.waits.claude;
  const { you, who, unnamed } = nameOf("human", undefined, DOES[locale], readerNow());
  return you ? words.waits.you : words.owners(who, unnamed === true);
}

/** The filter a board opens on: those waiting for the reader, when there are some. */
export const firstFilter = (threads: Discussion[]): NotesFilter =>
  threads.some((thread) => thread.waits === "you") ? "you" : "all";

/** Whether a discussion is one the filter shows. */
export const shows = (filter: NotesFilter, thread: Discussion): boolean =>
  filter === "all" || thread.waits === filter;

/** The three filters, each with how many discussions it holds; the one chosen pressed. */
export function filterBar(
  threads: Discussion[],
  chosen: NotesFilter,
  choose: (f: NotesFilter) => void,
): HTMLElement {
  const words = WORDS[locale];
  return h(
    "div",
    { class: "notes-filters", role: "group", "aria-label": words.filtersSaid },
    ...FILTERS.map((filter) =>
      h(
        "button",
        {
          type: "button",
          class: `quiet notes-filter filter-${filter}`,
          "aria-pressed": String(filter === chosen),
          "data-filter": filter,
          // Keyed, so the keyboard stays on it through the repaint it asks for.
          "data-focus": `notes-filter-${filter}`,
          onclick: () => choose(filter),
        },
        `${waitsSaid(filter)} ${threads.filter((thread) => shows(filter, thread)).length}`,
      ),
    ),
  );
}

/** What a discussion is about, in a line: its card, its link, or the whole board. */
const aboutSaid = (thread: Discussion): string =>
  thread.on
    ? thread.on.label === undefined
      ? t.cardGone(thread.on.id)
      : `${thread.on.id} · ${thread.on.label}`
    : t.wholeBoard;

/**
 * A discussion's line: who it waits for, what it is about, when, and its last word. Folded, it opens the
 * discussion; open, it says only who is waited for, and folds it again.
 */
export function threadLine(thread: Discussion, open: boolean, toggle: () => void): HTMLElement {
  const last = thread.notes.at(-1);
  const who = last ? nameOf(last.by, last.author, t.author, readerNow()).who : "";
  const waits = waitsSaid(thread.waits);
  return h(
    "button",
    {
      type: "button",
      class: "thread-line",
      "aria-expanded": String(open),
      // Open, it shows only who is waited for: its name says which discussion it folds.
      "aria-label": open ? `${waits} · ${aboutSaid(thread)}` : undefined,
      // The same key folded and open: the keyboard stays on the line it pressed.
      "data-focus": `thread-line-${thread.id}`,
      onclick: toggle,
    },
    h("span", { class: `thread-line-waits waits-${thread.waits}` }, waits),
    // Open, the discussion says its card and its words under the line: the line folds it, no more.
    !open && h("span", { class: "thread-line-on" }, aboutSaid(thread)),
    !open && last && h("time", { class: "thread-line-when", datetime: last.at }, noteWhen(last.at, locale)),
    !open && last && h("span", { class: "thread-line-last" }, `${who}: ${last.text.replace(/\s+/g, " ")}`),
  );
}
