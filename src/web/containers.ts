/**
 * The gesture on a system of a C4 context (T569): "Make its containers" while it opens no board, as
 * `sideco board new --from` does; then "Open its containers", the one board that details it (S13). Pure: what
 * the gesture says, and, at the click, what it sends; the page runs it.
 */
import type { Locale } from "../domain/i18n.ts";
import { type LevelTwo, levelTwo } from "../domain/level-two.ts";
import { detailedIn } from "../domain/origin.ts";
import { type Board, findBoard, type Workspace } from "../domain/workspace.ts";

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

/** What the gesture says, on which system of which context, and the board it opens once made. */
export interface ContainersGesture {
  label: string;
  context: string;
  system: string;
  title: string;
  opens?: string;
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
  const at = { context: board.id, system: card, title: WORDS[locale].title(system.label) };
  const opens = detailedIn(ws, card)?.id;
  return opens ? { ...at, label: WORDS[locale].open, opens } : { ...at, label: WORDS[locale].make };
}

/** What making them sends, read from the live workspace at the click: a free id then, not at the last paint. */
export function containersMade(live: Workspace, gesture: ContainersGesture): LevelTwo | undefined {
  const context = findBoard(live, gesture.context);
  return context && levelTwo(live, context, gesture.title, gesture.system);
}
