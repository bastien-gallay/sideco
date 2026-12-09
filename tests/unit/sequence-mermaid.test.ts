/**
 * A sequence written as Mermaid's sequenceDiagram (T586, S375): its participants in the order of their columns,
 * its messages in the order of their rows, a return dashed; nothing else (N332).
 */
import { expect, test } from "bun:test";
import { toMarkdown } from "../../src/domain/export/markdown.ts";
import { toMermaid } from "../../src/domain/export/mermaid.ts";
import { table } from "../support.ts";

const SIGN_IN = `
board new "Connexion" --format sequence --id connexion
add person "Client"
add container "API"
add database "Comptes"
link P1 CT1 "login"
link CT1 DB1 "lire le compte"
add return "jeton" --alias jeton
link CT1 @jeton
link @jeton P1
link CT1 CT1 "vérifier"
`;

test("participants by their columns, messages by their rows, a return dashed", () => {
  const t = table(SIGN_IN);
  expect(toMermaid(t.board())).toBe(
    [
      "sequenceDiagram",
      "  participant P1 as Client",
      "  participant CT1 as API",
      "  participant DB1 as Comptes",
      "  P1->>CT1: login",
      "  CT1->>DB1: lire le compte",
      "  CT1-->>P1: jeton",
      "  CT1->>CT1: vérifier",
    ].join("\n"),
  );
});

test("the order given by hand is the order written (T598)", () => {
  const t = table(`${SIGN_IN}move M2 --before M1\nmove DB1 --before P1`);
  const lines = toMermaid(t.board()).split("\n");
  expect(lines[1]).toBe("  participant DB1 as Comptes");
  expect(lines.indexOf("  CT1->>DB1: lire le compte")).toBeLessThan(lines.indexOf("  P1->>CT1: login"));
});

test("a message without both ends is not written, and the export says so", () => {
  const t = table(`${SIGN_IN}add message "perdu"`);
  const said = toMermaid(t.board());
  expect(said).toStartWith("%% lossy: M4 has no sender or no receiver: left out\nsequenceDiagram");
  expect(said).not.toContain("perdu");
});

test("a name that would end the line or the statement is written safely", () => {
  const t = table(
    'board new "S" --format sequence --id s\nadd person "A; B"\nadd system "C"\nlink P1 Y1 "x; y #1"',
  );
  const said = toMermaid(t.board());
  expect(said).toContain("participant P1 as A#59; B");
  expect(said).toContain("P1->>Y1: x#59; y #35;1");
});

test("the design note carries the sequenceDiagram", () => {
  const t = table(SIGN_IN);
  const md = toMarkdown(t.board(), { exportedAt: "2026-12-09T00:00:00Z" });
  expect(md).toContain("```mermaid\nsequenceDiagram\n");
});

test("a link that is no message's end is said lost, never dropped silently", () => {
  const t = table(`${SIGN_IN}link M1 DB1`);
  expect(toMermaid(t.board())).toStartWith(
    "%% lossy: the link M1 -> DB1 is no message's end: left out\nsequenceDiagram",
  );
});

test("a name keeps its wrap: and loses its line breaks", () => {
  const t = table(
    'board new "S" --format sequence --id s\nadd person "A"\nadd system "B"\nlink P1 Y1 "nowrap: jeton"',
  );
  t.do({ kind: "rename", board: "s", id: "P1", label: "lire\r\nle compte" });
  const said = toMermaid(t.board());
  expect(said).toContain("P1->>Y1: nowrap#58; jeton");
  expect(said).toContain("participant P1 as lire le compte");
});
