/**
 * A flow: actions, decisions and outcomes, placed from their links.
 */
import { DARK, type Format, t } from "./types.ts";

export const FLOW: Format = {
  id: "flow",
  name: t("Flow", "Flux"),
  purpose: t(
    "Which way does it go, and where does the path split?",
    "Par où passe-t-on, et où le chemin se sépare-t-il ?",
  ),
  guide: {
    what: "Follow one path through a process, and see where it splits.",
    how: [
      "Write the steps as actions, one after the other.",
      "Where the way on depends on an answer, add a decision, and name each way out.",
      "End each way with an outcome, the good ones and the failures.",
    ],
    ask: "Draw the flow of a password reset, with its failures",
  },
  layout: "graph",
  // Its cards show the start of their detail under their name (S128, T696, D83).
  describes: "prose",
  // One line: a diagram's cards are as tall as its tallest, one detail grows them all (D5).
  blurbLines: 1,
  lanes: [],
  types: [
    {
      // An action, not a step: a story map's step is a moment of the journey, this one something done.
      id: "action",
      label: t("Action", "Action"),
      prefix: "F",
      formerPrefixes: ["S"],
      formerIds: ["step"],
      fill: "#E8EEF4",
      ink: DARK,
      shape: "box",
      hint: t("An action", "Une action"),
    },
    {
      id: "decision",
      label: t("Decision", "Décision"),
      prefix: "D",
      fill: "#FFD23F",
      ink: DARK,
      shape: "diamond",
      hint: t("A question the rest depends on", "Une question dont dépend la suite"),
    },
    {
      id: "outcome",
      label: t("Outcome", "Issue"),
      prefix: "O",
      fill: "#6FCF97",
      ink: DARK,
      shape: "pill",
      hint: t("Where the path ends", "Là où le chemin s'arrête"),
    },
  ],
};
