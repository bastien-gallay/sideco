/**
 * SPIKE T503, not to merge: a sequence diagram. Participants stand in columns,
 * each with its lifeline; a message is a card linked from its sender and to its
 * receiver (N337), drawn as an arrow across, in the order of the cards.
 */
import { DARK, type Format, t } from "./types.ts";

export const SEQUENCE: Format = {
  id: "sequence",
  name: t("Sequence", "Séquence"),
  purpose: t("Who calls whom, in what order?", "Qui appelle qui, dans quel ordre ?"),
  layout: "graph",
  sequence: true,
  lanes: [],
  types: [
    {
      id: "participant",
      label: t("Participant", "Participant"),
      prefix: "P",
      fill: "#E8EEF4",
      ink: DARK,
      shape: "box",
      hint: t("Who takes part", "Qui prend part"),
    },
    {
      id: "message",
      label: t("Message", "Message"),
      prefix: "M",
      fill: "#FFFFFF",
      ink: DARK,
      shape: "box",
      hint: t("What one sends another", "Ce que l'un envoie à l'autre"),
    },
    {
      id: "return",
      label: t("Return", "Retour"),
      prefix: "R",
      fill: "#FFFFFF",
      ink: DARK,
      shape: "box",
      hint: t("The answer, drawn dashed", "La réponse, en pointillé"),
    },
  ],
};
