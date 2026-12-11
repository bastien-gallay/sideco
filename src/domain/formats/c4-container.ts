/**
 * The C4 container diagram: what the system is made of, the applications and
 * stores it is deployed as, and who talks to what.
 */
import { C4_CONTEXT } from "./c4-context.ts";
import { type ElementType, type Format, LIGHT, t } from "./types.ts";

/** Level 1's kinds, under the same ids and letters: a card copied from a context keeps what it is. */
const fromContext = (id: string): ElementType => {
  const type = C4_CONTEXT.types.find((k) => k.id === id);
  if (!type) throw new Error(`c4-context has no ${id}`);
  return type;
};

/**
 * C4, level 2 (T413): the containers of one system, an application or a service
 * deployed on its own, and its databases, with the people and the systems around
 * it. A container and a database share C4's colour and differ by the kind in
 * brackets; their technology is a tech: label. Drawn as level 1, top-down on the
 * graph of a flow. The system detailed is a frame round its containers (S456).
 */
export const C4_CONTAINER: Format = {
  ...C4_CONTEXT,
  id: "c4-container",
  name: t("C4 · Containers", "C4 · Conteneurs"),
  purpose: t(
    "What is the system made of, and who talks to what?",
    "De quoi le système est-il fait, et qui parle à quoi ?",
  ),
  guide: {
    what: "Open the system's box: the applications and the data stores it is made of.",
    how: [
      "One container for each thing that runs or stores: a web app, an API, a database.",
      "Say each one's technology, and what it does in its description.",
      'Link who talks to whom, and how: "reads from", "calls over HTTPS".',
    ],
    ask: "Draw the containers of this repository",
  },
  framed: t("Container diagram", "Diagramme de conteneurs"),
  // Put on a link inside a system, it goes in its frame (T685).
  insert: { type: "container", label: t("Insert a card", "Insérer une carte") },
  types: [
    fromContext("person"),
    {
      id: "container",
      label: t("Container", "Conteneur"),
      prefix: "CT",
      fill: "#3274B9",
      dark: "#7FB5EA",
      ink: LIGHT,
      shape: "box",
      hint: t(
        "An application or a service deployed on its own; its technology as a tech: label",
        "Une application ou un service déployé à part ; sa technologie en étiquette tech:",
      ),
    },
    {
      id: "database",
      label: t("Database", "Base de données"),
      prefix: "DB",
      fill: "#3274B9",
      dark: "#7FB5EA",
      ink: LIGHT,
      shape: "cylinder",
      hint: t(
        "A database or a store; its technology as a tech: label",
        "Une base de données ou un stockage ; sa technologie en étiquette tech:",
      ),
    },
    // The system detailed: its containers and databases attached to it are drawn inside it (S456).
    { ...fromContext("system"), frames: ["container", "database"] },
    fromContext("external"),
  ],
};
