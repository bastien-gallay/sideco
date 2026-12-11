/**
 * A class diagram at its simplest: the objects of a design, their properties, and
 * how they hold together.
 */
import { type Format, LIGHT, t } from "./types.ts";

/**
 * Classes (T409): one kind of card, the class, its name and its properties, one per
 * line in its detail, which a card shows under its name. Its relations are Sideco's
 * ordinary links, named freely; types, visibility, kinds of relation and
 * inheritance come later (S448). Drawn in outline, as the C4s, top-down on the graph.
 */
export const CLASS_DIAGRAM: Format = {
  id: "class-diagram",
  name: t("Classes", "Classes"),
  purpose: t(
    "Which objects, with which properties, and how do they hold together?",
    "Quels objets, avec quelles propriétés, et comment se tiennent-ils ?",
  ),
  guide: {
    what: "Name the objects of the domain, their properties, and how they hold together.",
    how: [
      "One card for each class, its properties in its detail, one a line.",
      "Link the classes that hold or use each other, and name the link.",
      "Keep to what the conversation needs, not the whole code.",
    ],
    ask: "Draw the classes behind a board and its cards",
  },
  layout: "graph",
  insert: { type: "class", label: t("Insert a card", "Insérer une carte") },
  lanes: [],
  describes: "list",
  relations: true,
  look: { outline: true, kinds: false, width: 200, blurbLines: 8 },
  types: [
    {
      id: "class",
      label: t("Class", "Classe"),
      prefix: "CL",
      fill: "#2E7D6B",
      dark: "#6FCFB6",
      ink: LIGHT,
      shape: "box",
      hint: t(
        "An object of the design; its detail is its properties, one property per line",
        "Un objet de la conception ; son détail est la liste de ses propriétés, une propriété par ligne",
      ),
    },
  ],
};
