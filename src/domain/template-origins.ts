/**
 * The card each board of a template details (S13, T653): laid once every board of the template is made, so that a
 * card on a board made after the one that details it is there, and followed to the id the template gave it, as a
 * card whose id the project already holds is given anew. A card the template does not hold, or that bears another
 * name than the one the model says, is not it: the board comes without it. The page (templates.ts) and
 * `sideco init --template` (template.ts) both lay them so, the same commands.
 */
import type { Command } from "./commands.ts";
import type { TemplateFile } from "./template.ts";

/** A board of a template as it is planned: its id, and the commands that make it, from its model file. */
export interface PlannedBoard {
  board: string;
  commands: readonly Command[];
}

interface ModelCard {
  id?: unknown;
  label?: unknown;
}

const cardsOf = (model: unknown): ModelCard[] => {
  const elements = (model as { elements?: unknown } | null)?.elements;
  return Array.isArray(elements) ? (elements as ModelCard[]) : [];
};

/**
 * The id the template gave a card of a model, by its id in the file: fromModel adds one card a model element, in
 * their order, so the element's place says its add.
 */
function givenId(model: unknown, made: PlannedBoard, id: string, label: unknown): string | undefined {
  const at = cardsOf(model).findIndex(
    (card) => card.id === id && (label === undefined || card.label === label),
  );
  if (at < 0) return undefined;
  const adds = made.commands.filter((c) => c.kind === "add");
  const add = adds[at];
  return add?.kind === "add" ? add.id : undefined;
}

/** The `origin` commands that lay, once all its boards are made, the card each board of a template details. */
export function templateOrigins(files: readonly TemplateFile[], made: readonly PlannedBoard[]): Command[] {
  const origins: Command[] = [];
  files.forEach((file, i) => {
    const { origin, originLabel } = (file.model ?? {}) as { origin?: unknown; originLabel?: unknown };
    const board = made[i]?.board;
    if (typeof origin !== "string" || !board) return;
    const card = files
      .map((other, j) =>
        j === i || !made[j] ? undefined : givenId(other.model, made[j], origin, originLabel),
      )
      .find((id) => id !== undefined);
    if (card) origins.push({ kind: "origin", board, card });
  });
  return origins;
}
