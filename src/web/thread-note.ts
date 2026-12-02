/** One note of a discussion, as the page shows it: who wrote it, its id, its words. */

import { h } from "./dom.ts";
import { t } from "./locale.ts";
import { markdownNodes } from "./markdown.ts";
import type { Discussion } from "./view.ts";

export function noteItem(note: Discussion["notes"][number]): HTMLElement {
  return h(
    "li",
    { class: `by-${note.by}`, "data-note": note.id },
    h("span", { class: "thread-author" }, t.author[note.by]),
    h("span", { class: "thread-id" }, note.id),
    h("div", { class: "thread-text" }, ...markdownNodes(note.text)),
  );
}
