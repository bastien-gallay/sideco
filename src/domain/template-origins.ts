/**
 * The card each board of a template details (S13, T653): laid once every board of the template is made, so that a
 * card on a board made after the one that details it is there, and followed to the id the template gave it, as a
 * card whose id the project already holds is given anew. The model says the card by its id and its name, as import
 * reads it (T574): a card the template does not hold, of another name, or one an earlier board details already, is
 * not laid, and the board comes without it. The page (templates.ts) and `sideco init --template` (template.ts) both
 * plan a template so, the same commands.
 */
import type { Command } from "./commands.ts";
import { fromModel } from "./export/model.ts";
import type { Workspace } from "./workspace.ts";

/** A board of a template as it is planned: its model, its id, and the commands that make it. */
export interface PlannedBoard {
  model: unknown;
  board: string;
  commands: readonly Command[];
}

interface ModelCard {
  id?: unknown;
  label?: unknown;
}

/** The commands that make a template's board: the card it details is laid once all are made. */
export function boardCommands(model: unknown, board: string, ws: Workspace): Command[] {
  if (typeof model !== "object" || model === null || Array.isArray(model)) return fromModel(model, board, ws);
  const { origin: _origin, originLabel: _label, ...rest } = model as Record<string, unknown>;
  return fromModel(rest, board, ws);
}

const cardsOf = (model: unknown): ModelCard[] => {
  const elements = (model as { elements?: unknown } | null)?.elements;
  return Array.isArray(elements) ? (elements as ModelCard[]) : [];
};

/**
 * The id the template gave a card of a model, by its id and name in the file: fromModel adds one card a model
 * element, in their order, so the element's place says its add, and the add's name says it is that one.
 */
function givenId(made: PlannedBoard, id: string, label: string): string | undefined {
  const at = cardsOf(made.model).findIndex((card) => card.id === id && card.label === label);
  const add = at < 0 ? undefined : made.commands.filter((c) => c.kind === "add")[at];
  return add?.kind === "add" && add.label === label ? add.id : undefined;
}

/** A template planned: its boards in order, and the commands that make them, the cards they detail laid last. */
export function withOrigins(made: readonly PlannedBoard[]): {
  boards: string[];
  commands: Command[];
  origins: Command[];
} {
  const origins: Command[] = [];
  const laid = new Set<string>();
  for (const one of made) {
    const { origin, originLabel } = (one.model ?? {}) as { origin?: unknown; originLabel?: unknown };
    if (typeof origin !== "string" || typeof originLabel !== "string") continue;
    const card = made
      .filter((other) => other !== one)
      .map((other) => givenId(other, origin, originLabel))
      .find((id) => id !== undefined);
    // One card, one board: the first board that details it keeps it.
    if (!card || laid.has(card)) continue;
    laid.add(card);
    origins.push({ kind: "origin", board: one.board, card });
  }
  return {
    boards: made.map((m) => m.board),
    commands: [...made.flatMap((m) => m.commands), ...origins],
    origins,
  };
}
