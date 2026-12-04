/**
 * The links of a card, as its Detail tab lists them (S310): those it leads by,
 * then those it comes by, each with the card at its other end and the link's
 * name. The board offers a link to the pointer only; the panel, to the keyboard.
 */
import { kinOf } from "../domain/kin.ts";
import { type Board, findElement } from "../domain/workspace.ts";

export interface LinkRow {
  src: string;
  dst: string;
  /** The card leads by it, rather than comes by it. */
  out: boolean;
  /** The card at its other end: its id and its words. */
  other: string;
  label: string | undefined;
  /** A plain relation, with no arrow (T332). */
  undirected: boolean;
  /** Not a link: `dst` is a part of `src`, a task of its story (T455). Detach lets it go. */
  part?: true;
}

export function linkRows(board: Board, id: string): LinkRow[] {
  const said = (end: string): string => {
    const el = findElement(board, end);
    return el ? `${end} ${el.label.replace(/\s+/g, " ").trim()}` : end;
  };
  const row = (e: Board["edges"][number], out: boolean): LinkRow => {
    const other = said(out ? e.dst : e.src);
    return { src: e.src, dst: e.dst, out, other, label: e.label, undirected: e.undirected === true };
  };
  const part = (src: string, dst: string, out: boolean): LinkRow => {
    const other = said(out ? dst : src);
    return { src, dst, out, other, label: undefined, undirected: false, part: true };
  };
  // Its parent first, then its parts: the split of a retro's gathering stays on its links.
  const kin = kinOf(board, id);
  const parts: LinkRow[] = kin.gathered
    ? []
    : [
        ...(kin.parent ? [part(kin.parent, id, false)] : []),
        ...kin.children.map((child) => part(id, child, true)),
      ];
  return [
    ...parts,
    ...board.edges.filter((e) => e.src === id).map((e) => row(e, true)),
    ...board.edges.filter((e) => e.dst === id).map((e) => row(e, false)),
  ];
}
