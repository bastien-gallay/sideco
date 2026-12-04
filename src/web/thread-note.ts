/** One note of a discussion, as the page shows it: who wrote it, its id, when, its words. */

import { cardBoard } from "./cited.ts";
import type { Discussion } from "./discussions.ts";
import { h } from "./dom.ts";
import { locale, t } from "./locale.ts";
import { markdownNodes } from "./markdown.ts";
import { noteWhen } from "./note-when.ts";

export function noteItem(note: Discussion["notes"][number]): HTMLElement {
  return h(
    "li",
    { class: `by-${note.by}`, "data-note": note.id },
    h("span", { class: "thread-author" }, t.author[note.by]),
    h("span", { class: "thread-id" }, note.id),
    h("time", { class: "thread-when", datetime: note.at }, noteWhen(note.at, locale)),
    h("div", { class: "thread-text" }, ...markdownNodes(note.text, cardBoard)),
  );
}
