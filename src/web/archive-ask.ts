/**
 * The Archive… gesture of a kanban's done column (T443): a dialog that says which board the done cards go
 * to, which go and which stay, and why, before anything moves. Archiving sends the one move to another
 * board the command line sends too, so that one Undo takes it all back (T442). Its words are in
 * archive-words.ts, what it shows in archive-preview.ts.
 */
import { archiving } from "../domain/archive.ts";
import { filedWith } from "../domain/folders.ts";
import type { Board } from "../domain/workspace.ts";
import { archiveFor, previewOf } from "./archive-preview.ts";
import { WORDS } from "./archive-words.ts";
import { h } from "./dom.ts";
import { mountHeadButton } from "./head-button.ts";
import { locale } from "./locale.ts";
import { sendTogether, state } from "./store.ts";

const archiveAsk = h("dialog", { class: "sheet archive-ask" });

/** A list under its heading, or nothing when there is nothing in it. */
const listed = (heading: string, lines: readonly string[], kind: string): HTMLElement[] =>
  lines.length === 0
    ? []
    : [
        h("h3", {}, heading),
        h("ul", { class: `archive-${kind}` }, ...lines.map((line) => h("li", {}, line))),
      ];

/** Opens the dialog on `board`, its done cards sorted by `archiving`; the focus goes to the board chosen. */
export function askArchive(board: Board): void {
  if (!archiveAsk.isConnected) document.body.append(archiveAsk);
  const w = WORDS[locale];
  const plan = archiving(board);
  const preview = previewOf(board, plan, locale);
  const others = state.live.boards.filter((b) => b.id !== board.id);
  const first = archiveFor(board.id, others);
  const to = h(
    "select",
    { class: "archive-to", "aria-label": w.to },
    ...others.map((b) => h("option", { value: b.id, selected: b.id === first }, b.title)),
  );
  const close = (): void => archiveAsk.close();
  const go = (): void => {
    close();
    // An archive with no folder yet goes in its source's (T520): first, so that one undo takes all back.
    const archive = others.find((b) => b.id === to.value);
    void sendTogether([
      ...(archive ? filedWith(board, archive) : []),
      { kind: "transfer", board: board.id, ids: plan.take, to: to.value },
    ]);
  };
  const possible = others.length > 0 && plan.take.length > 0;
  archiveAsk.replaceChildren(
    h("h2", {}, w.title),
    others.length > 0 ? h("label", {}, w.to, " ", to) : h("p", {}, w.noBoard),
    ...listed(w.leaving(plan.take.length), preview.leaving, "leaving"),
    ...listed(w.staying(plan.stay.length), preview.staying, "staying"),
    ...(plan.take.length === 0 ? [h("p", {}, w.none)] : []),
    h(
      "div",
      { class: "actions" },
      h("button", { type: "button", class: "quiet", onclick: close }, w.cancel),
      possible
        ? h("button", { type: "button", class: "archive-go", onclick: go }, w.archive(plan.take.length))
        : null,
    ),
  );
  archiveAsk.showModal();
  (others.length > 0 ? to : archiveAsk.querySelector<HTMLButtonElement>("button"))?.focus();
}

/** Answers the Archive… button drawn in `root`, for the board live on screen: one seen in the past archives nothing. */
export function mountArchive(root: SVGSVGElement, live: () => Board | undefined): void {
  mountHeadButton(root, "data-archive", () => {
    const board = live();
    if (board) askArchive(board);
    return board !== undefined;
  });
}
