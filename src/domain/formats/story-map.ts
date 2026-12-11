/**
 * A story map: activities along a timeline, the steps under them, and the stories
 * in lanes across them, what ships first above.
 */
import { DARK, type Format, LIGHT, t } from "./types.ts";

export const STORY_MAP: Format = {
  id: "story-map",
  name: t("Story Mapping", "Story Mapping"),
  purpose: t(
    "What journey does the user follow, and what ships first?",
    "Quel parcours l'utilisateur suit-il, et que livre-t-on d'abord ?",
  ),
  guide: {
    what: "Lay the user's journey from left to right, then choose what ships first.",
    how: [
      "Across the top, the activities the user goes through, in order, and the steps of each under it.",
      "Under each step, the stories that make it possible.",
      "Sort the stories into slices, what ships first above: a first release that crosses the whole journey.",
    ],
    ask: "Map the journey of a first-time buyer, and what a first release needs",
  },
  layout: "timeline",
  // Its cards show the start of their detail under their name (S128, T696, D83).
  describes: "prose",
  blurbLines: 2,
  // Its own lane, under the others: a story of no lane is there (T404).
  lanes: [{ id: "to-sort", label: t("To sort", "À trier") }],
  backbone: ["activity", "step"],
  sliced: "story",
  types: [
    {
      id: "activity",
      label: t("Activity", "Activité"),
      prefix: "A",
      fill: "#1A6FAE",
      ink: LIGHT,
      shape: "sticky",
      hint: t("A broad user goal", "Un grand but de l'utilisateur"),
    },
    {
      // A step, not a task: a kanban's task is a piece of work, this one a moment of the journey.
      id: "step",
      label: t("Step", "Étape"),
      prefix: "J",
      formerIds: ["task"],
      formerPrefixes: ["T"],
      fill: "#6FCF97",
      ink: DARK,
      shape: "sticky",
      hint: t("A step of the journey", "Une étape du parcours"),
    },
    {
      id: "story",
      label: t("Story", "Story"),
      prefix: "S",
      fill: "#FCEFA1",
      ink: DARK,
      shape: "sticky",
      hint: t("A shippable slice", "Une tranche livrable"),
    },
  ],
};
