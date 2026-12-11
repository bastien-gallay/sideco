/**
 * A retrospective: points in lanes, from what went well to what to try, and the
 * actions they lead to.
 */
import { DARK, type Format, t } from "./types.ts";

export const RETRO: Format = {
  id: "retro",
  name: t("Retrospective", "Rétrospective"),
  purpose: t(
    "What do we keep, what do we stop, what do we try?",
    "Que garde-t-on, qu'arrête-t-on, qu'essaie-t-on ?",
  ),
  guide: {
    what: "Look back on a stretch of work together, and choose what changes.",
    how: [
      "Each writes observations, in Went well and in Didn't go well.",
      "Gather the ones that say the same, and talk about the biggest piles.",
      "Make a few of them actions: what to keep, what to stop, what to try.",
    ],
    ask: "Open a retro of this week, and add what you noticed",
  },
  layout: "columns",
  // Its cards show the start of their detail under their name (S128, T696, D83).
  describes: "prose",
  blurbLines: 2,
  ownLanes: true,
  lanes: [
    { id: "went-well", label: t("Went well", "Ce qui a marché") },
    { id: "went-badly", label: t("Didn't go well", "Ce qui a coincé") },
    { id: "keep", label: t("Keep", "On garde") },
    { id: "drop", label: t("Stop", "On arrête") },
    { id: "try", label: t("Try", "On essaie") },
  ],
  types: [
    {
      id: "point",
      label: t("Observation", "Constat"),
      prefix: "Q",
      formerPrefixes: ["K", "P"],
      leadsTo: { type: "action", label: t("Make an action of it", "En faire une action") },
      gathers: true,
      fill: "#FCEFA1",
      ink: DARK,
      shape: "sticky",
      hint: t("Something observed", "Un fait observé"),
    },
    {
      id: "action",
      label: t("Action", "Action"),
      prefix: "T",
      formerPrefixes: ["A"],
      fill: "#6FCF97",
      ink: DARK,
      shape: "sticky",
      hint: t("What we will do, and who", "Ce qu'on fera, par qui"),
      home: "try",
    },
  ],
};
