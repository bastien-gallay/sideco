/**
 * The choices of the menu that sends the cards chosen elsewhere (S333): the columns of
 * the board, then the other boards of the project, which take them under their ids (T331).
 */
import { h } from "./dom.ts";

export interface MenuWords {
  laneHint: string;
  boards: string;
}

export function laneOptions(
  words: MenuWords,
  lanes: readonly (readonly [string, string])[],
  others: readonly { id: string; title: string }[],
): HTMLElement[] {
  const toBoards = (label: string, prefix: string) =>
    h("optgroup", { label }, ...others.map((b) => h("option", { value: `${prefix}:${b.id}` }, b.title)));
  return [
    h("option", { value: "" }, words.laneHint),
    ...lanes.map(([id, name]) => h("option", { value: id }, name)),
    ...(others.length > 0 ? [toBoards(words.boards, "board")] : []),
  ];
}
