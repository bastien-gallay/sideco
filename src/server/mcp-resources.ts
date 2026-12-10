/**
 * The cards as MCP resources (T563): an agent's @ lists them, and the one chosen is joined to
 * the prompt as `sideco show ID --resolved` gives it, its detail, links and threads, with no tool call.
 * Reading one follows nothing: the user chose it, not the agent.
 */

import { describeCard } from "../domain/describe.ts";
import { filesAt } from "../domain/files-at.ts";
import { isDone } from "../domain/formats.ts";
import type { Board, Element, Workspace } from "../domain/model.ts";
import { findBoard } from "../domain/workspace.ts";

const SCHEME = "sideco://";
const MIME = "text/plain";

/** An address that names no card: the protocol's "resource not found". */
export class NoCard extends Error {
  readonly code = -32002;
}

interface Resource {
  uri: string;
  name: string;
  title: string;
  description: string;
  mimeType: string;
}

/**
 * The open cards of every board (D29): the done ones, hundreds on an old kanban, would crowd what the
 * agent's @ finds. Done as the board says it: the last lane of a kanban, a mark elsewhere. A done card
 * is still read at its address.
 */
export function listResources(ws: Workspace): { resources: Resource[] } {
  return {
    resources: ws.boards.flatMap((board) =>
      board.elements.filter((e) => !isDone(board, e)).map((e) => resourceOf(board, e)),
    ),
  };
}

/**
 * Claude Code shows "server:address" cut at some 30 characters, then the description: its id first in
 * both, since the plugin's server name alone, "plugin:sideco:sideco", takes 20 of them. The name is
 * what the user's "T205" or a word is matched against, and what is said once the card is read.
 */
function resourceOf(board: Board, card: Element): Resource {
  const name = `${card.id} ${card.label}`;
  return {
    uri: `${SCHEME}${card.id}/${board.id}`,
    name,
    title: name,
    description: `${name} · ${board.title}`,
    mimeType: MIME,
  };
}

/** The card an address names, as `sideco show ID --resolved` says it, read whole; an image its detail cites, by its path. */
export function readResource(
  ws: Workspace,
  dataDir: string | undefined,
  uri: unknown,
): { contents: { uri: string; mimeType: string; text: string }[] } {
  const address = typeof uri === "string" && uri.startsWith(SCHEME) ? uri : undefined;
  const [id, boardId] = address?.slice(SCHEME.length).split("/") ?? [];
  const board = boardId === undefined ? undefined : findBoard(ws, boardId);
  if (!address || !board || id === undefined || !board.elements.some((e) => e.id === id))
    throw new NoCard(`no card at ${String(uri)}: resources/list gives each card's address`);
  return {
    contents: [{ uri: address, mimeType: MIME, text: filesAt(describeCard(board, id, ws, true), dataDir) }],
  };
}
