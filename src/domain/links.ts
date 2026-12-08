/**
 * The address of a board in the page, and of a card on it: `#/b/BOARD` and
 * `#/b/BOARD/ID`. An element id is given once in the whole project, and a card's
 * link carries its board too: where to look. The page reads it, and the CLI prints it.
 */
import { type BoardId, type ElementId, isBoardId, isElementId } from "./ids.ts";

export interface Linked {
  board: BoardId;
  card?: ElementId;
  /** A note, in place of a card (T406): the page opens its discussion. */
  note?: string;
}

/** A note's id: N and a number. No card's prefix starts with N (T412), so a link tells one from a card. */
export const isNoteId = (value: string): boolean => /^N[1-9][0-9]*$/.test(value);

/** Where a link sends the page already open, and the word it answers with (T378). */
export interface Go extends Linked {
  nonce: string;
}

/** Every board at a glance: the home page (T90). */
export const HOME_LINK = "#/boards";

/**
 * How long a page hidden still counts as in sight for a `/go/` link (T518): the link's own tab, opened in the
 * page's window, hid it that moment ago.
 */
export const JUST_HIDDEN_MS = 3000;

export const boardLink = (board: BoardId): string => `#/b/${board}`;

export const cardLink = (board: BoardId, card: ElementId): string => `${boardLink(board)}/${card}`;

/**
 * The link a reply gives, under the space: the companion sends the page already
 * open to the board or the card, and the link's own tab closes (T378).
 */
export const goLink = (board: BoardId, card?: ElementId): string => linkOf("go", board, card);

/** The links a companion serves: `go` (T378), or the page's own, `hash`, from one started before them. */
export type Links = "go" | "hash";

/** The link to a board, or to a card on it, as a companion that serves `links` reads it (T393). */
export function linkOf(links: Links, board: string, card?: string): string {
  const path = card === undefined ? board : `${board}/${card}`;
  return links === "go" ? `go/${path}` : `#/b/${path}`;
}

/** The board and the card an address names; nothing when it is not one of ours. */
export function readLink(hash: string): Linked | undefined {
  const [head, kind, board, card, ...rest] = hash.split("/");
  if (head !== "#" || kind !== "b" || board === undefined || !isBoardId(board) || rest.length > 0)
    return undefined;
  if (card === undefined) return { board };
  if (isNoteId(card)) return { board, note: card };
  return isElementId(card) ? { board, card } : undefined;
}

/** The project a page is the space of, from its path `/w/<id>/` (T313). */
export const spaceOf = (path: string): string | undefined => /^\/w\/([\w.-]+)\//.exec(path)?.[1];

/** A project the companion knows, as `/api/spaces` gives it. */
export interface KnownSpace {
  id: string;
  root: string;
  open: boolean;
}

/**
 * The choices of the project picker: each project by its folder's name, the
 * whole path for a reader who hovers it. None while there is only one: the
 * picker has nothing to offer.
 */
export function spaceChoices(
  spaces: KnownSpace[],
): { id: string; name: string; root: string; open: boolean }[] {
  if (spaces.length < 2) return [];
  return spaces.map(({ id, root, open }) => ({
    id,
    root,
    open,
    name: root.split(/[\\/]/).filter(Boolean).pop() ?? root,
  }));
}
