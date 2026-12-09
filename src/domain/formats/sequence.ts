/**
 * The sequence diagram (S371): who calls whom, and in what order. Participants stand in columns, each with its
 * lifeline; a message is a card linked from its sender and to its receiver (N337, N615), drawn as an arrow across,
 * in the order of the cards; a return is a kind of its own, dashed (N331). The participants are C4's kinds, under
 * their ids and letters, so that a card keeps what it is between a C4 diagram and a sequence (O2, S472).
 */
import { C4_CONTAINER } from "./c4-container.ts";
import { type ElementType, type Format, LIGHT, t } from "./types.ts";

/** A kind of C4's, as level 2 has it, without the frame a system is there. */
const fromC4 = (id: string): ElementType => {
  const type = C4_CONTAINER.types.find((k) => k.id === id);
  if (!type) throw new Error(`c4-container has no ${id}`);
  const { frames: _frames, ...kind } = type;
  return kind;
};

export const SEQUENCE: Format = {
  id: "sequence",
  name: t("Sequence", "Séquence"),
  purpose: t("Who calls whom, and in what order?", "Qui appelle qui, et dans quel ordre ?"),
  guide: {
    what: "Say an exchange between components, call by call, in the order it happens.",
    how: [
      "Add the participants first, left to right: who sends, who answers.",
      "Then each message in turn: link its sender to its receiver, with the message's name.",
      "An answer is a return, drawn dashed.",
    ],
    ask: "Draw the sequence of a sign-in",
  },
  layout: "sequence",
  lanes: [],
  look: { outline: true, kinds: true, width: 180, blurbLines: 2 },
  types: [
    fromC4("person"),
    fromC4("system"),
    fromC4("container"),
    fromC4("database"),
    fromC4("external"),
    {
      id: "message",
      label: t("Message", "Message"),
      prefix: "M",
      fill: "#59636E",
      dark: "#9AA4AE",
      ink: LIGHT,
      shape: "box",
      hint: t(
        "What one sends another: linked from its sender, to its receiver",
        "Ce que l'un envoie à l'autre : lié de l'émetteur, vers le destinataire",
      ),
      arrow: "solid",
    },
    {
      id: "return",
      label: t("Return", "Retour"),
      prefix: "RT",
      fill: "#59636E",
      dark: "#9AA4AE",
      ink: LIGHT,
      shape: "box",
      hint: t("The answer to a message, drawn dashed", "La réponse à un message, en pointillé"),
      arrow: "dashed",
    },
  ],
};
