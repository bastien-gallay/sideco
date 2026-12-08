/**
 * The gesture on a system of a C4 context (T569): "Make its containers" while it opens no board, as
 * `sideco board new --from` does; then "Open its containers", the one board that details it (S13). Pure: what
 * the gesture says and sends; the page runs it.
 */
import type { Command } from "../domain/commands.ts";
import type { Locale } from "../domain/i18n.ts";
import { levelTwo } from "../domain/level-two.ts";
import { detailedIn } from "../domain/origin.ts";
import type { Board, Workspace } from "../domain/workspace.ts";

const WORDS = {
  en: {
    make: "Make its containers",
    open: "Open its containers",
    title: (label: string) => `${label} containers`,
  },
  fr: {
    make: "Créer ses conteneurs",
    open: "Ouvrir ses conteneurs",
    title: (label: string) => `Conteneurs de ${label}`,
  },
} satisfies Record<Locale, unknown>;

/** What the gesture says, the board it opens, and what it sends first: nothing when that board is there. */
export interface ContainersGesture {
  label: string;
  board: string;
  commands: Command[];
}

/** The gesture on card `card` of `board`: only on a system of a c4-context. */
export function containersGesture(
  ws: Workspace,
  board: Board,
  card: string,
  locale: Locale,
): ContainersGesture | undefined {
  if (board.format !== "c4-context") return undefined;
  const system = board.elements.find((e) => e.id === card);
  if (system?.type !== "system") return undefined;
  const opens = detailedIn(ws, card);
  if (opens) return { label: WORDS[locale].open, board: opens.id, commands: [] };
  const made = levelTwo(ws, board, WORDS[locale].title(system.label), card);
  return { label: WORDS[locale].make, board: made.board, commands: made.commands };
}
