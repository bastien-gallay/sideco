/**
 * A card put on a link (S526, T683, D80): `add TYPE "Title" --between A B` cuts the link A → B and links the
 * new card N on both sides, in the gesture that adds it, so that one undo takes it all back. A → N keeps the
 * link's name and its notes, as a flow's branch keeps leaving its decision; N → B takes `--edge`; a plain
 * relation stays plain on both halves. On any diagram. A link has no point of its own: only its two cards.
 */
import { type Command, CommandError } from "./commands.ts";
import type { BoardEvent, Point } from "./events.ts";
import type { Format } from "./formats.ts";
import { requireElement } from "./guards.ts";
import { layoutBoard } from "./layout/index.ts";
import { notesFollow } from "./link-notes.ts";
import { kindOf } from "./model.ts";
import type { Board, Element } from "./workspace.ts";

type Add = Extract<Command, { kind: "add" }>;

/** Refused before anything is minted: `--between` with `--from`, on a board with no links, or no such link. */
export function checkBetween(board: Board, format: Format, cmd: Add): void {
  if (!cmd.between) return;
  if (cmd.from !== undefined)
    throw new CommandError(
      "--between and --from both link the new card: give one, between (the link to cut) or from (the card it follows)",
    );
  if (format.layout !== "graph")
    throw new CommandError(`${format.name.en} boards have no links to cut: --between works on a diagram`);
  const { src, dst } = cmd.between;
  requireElement(board, src);
  requireElement(board, dst);
  if (!board.edges.some((e) => e.src === src && e.dst === dst))
    throw new CommandError(`no link ${src} → ${dst} on "${board.id}"`);
}

/** The link cut and laid again through the new card `id`: its name on the first half, `--edge` on the second. */
export function cutThrough(board: Board, cmd: Add, id: string): BoardEvent[] {
  if (!cmd.between) return [];
  const { src, dst } = cmd.between;
  const link = board.edges.find((e) => e.src === src && e.dst === dst);
  if (!link) return [];
  const kind = kindOf(link);
  return [
    { event: "EdgeRemoved", board: board.id, src, dst },
    { event: "EdgeAdded", board: board.id, src, dst: id, label: link.label, ...kind },
    { event: "EdgeAdded", board: board.id, src: id, dst, label: cmd.edgeLabel, ...kind },
    ...notesFollow(board, { src, dst }, { src, dst: id }),
  ];
}

type Box = { x: number; y: number; w: number; h: number };
/** The room kept between two cards set side by side. */
const GAP = 16;
const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** How far aside a card is tried, card widths each way, before its usual place under the card it comes from. */
const ASIDE = 3;

/**
 * On a diagram placed by hand, where the new card goes: its middle at the middle of the link's two cards, else
 * the nearest free place beside it on that line, a card's width at a time each way; undefined when none is.
 */
export function middleOf(
  board: Board,
  between: { src: string; dst: string },
  added: Element,
): Point | undefined {
  const scene = layoutBoard({ ...board, elements: [...board.elements, added] });
  const [a, b, n] = [between.src, between.dst, added.id].map((id) => scene.cards.find((c) => c.id === id));
  if (!a || !b || !n) return undefined;
  const middle = {
    x: Math.round((a.x + a.w / 2 + b.x + b.w / 2) / 2 - n.w / 2),
    y: Math.round((a.y + a.h / 2 + b.y + b.h / 2) / 2 - n.h / 2),
  };
  const others = scene.cards.filter((c) => c.id !== added.id && !c.frame);
  const steps = [0, ...Array.from({ length: ASIDE }, (_, i) => [i + 1, -(i + 1)]).flat()];
  return steps
    .map((k) => ({ x: middle.x + k * (n.w + GAP), y: middle.y }))
    .find((at) => !others.some((c) => overlaps({ ...at, w: n.w, h: n.h }, c)));
}
