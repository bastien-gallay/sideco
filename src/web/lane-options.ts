/**
 * The choices of the menu that sends the cards chosen elsewhere (S333): the columns of
 * the board, then the other boards of the project, which take them under their ids (T331)
 * or a copy of them under new ids (T398); first among them, a new board (T366).
 */
import { h } from "./dom.ts";

export interface MenuWords {
  laneHint: string;
  boards: string;
  copies: string;
}

export function laneOptions(
  words: MenuWords,
  lanes: readonly (readonly [string, string])[],
  others: readonly { id: string; title: string }[],
  fresh?: HTMLElement,
): HTMLElement[] {
  const toBoards = (label: string, prefix: string, first?: HTMLElement) =>
    h(
      "optgroup",
      { label },
      first,
      ...others.map((b) => h("option", { value: `${prefix}:${b.id}` }, b.title)),
    );
  return [
    h("option", { value: "" }, words.laneHint),
    ...lanes.map(([id, name]) => h("option", { value: id }, name)),
    ...(others.length > 0 || fresh ? [toBoards(words.boards, "board", fresh)] : []),
    ...(others.length > 0 ? [toBoards(words.copies, "copy")] : []),
  ];
}

/** What a choice of another board does: the cards moved there, or copied. */
export function toBoard(value: string): { kind: "transfer" | "copy"; to: string } | undefined {
  const [, how, to] = /^(board|copy):(.+)$/.exec(value) ?? [];
  return to ? { kind: how === "copy" ? "copy" : "transfer", to } : undefined;
}
