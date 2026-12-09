/**
 * A message in one gesture (T584, S371, D48): on a sequence, a link between two participants is a message, a card
 * linked from its sender and to its receiver (N337, N615), added after the others; one undo takes all three back.
 */
import { expect, test } from "bun:test";
import { CommandError } from "../../src/domain/commands.ts";
import { findFormat } from "../../src/domain/formats.ts";
import { drawnMessageName } from "../../src/domain/sequence-link.ts";
import { table } from "../support.ts";

const SIGN_IN = `
board new "Connexion" --format sequence --id connexion
add person "Client"
add container "API"
add database "Comptes"
`;

const edges = (t: ReturnType<typeof table>): string[] =>
  t.board().edges.map((e) => `${e.src}>${e.dst}${e.label ? `:${e.label}` : ""}`);

test("a link between two participants adds the message, linked from the sender and to the receiver", () => {
  const t = table(SIGN_IN);
  const minted = t.do({ kind: "link", board: "connexion", src: "P1", dst: "CT1", label: "login" });
  expect(minted).toBe("M1");
  expect(t.board().elements.at(-1)).toMatchObject({ id: "M1", type: "message", label: "login" });
  expect(edges(t)).toEqual(["P1>M1", "M1>CT1"]);
});

test("the messages follow one another in the order they are said", () => {
  const t = table(SIGN_IN);
  t.do({ kind: "link", board: "connexion", src: "P1", dst: "CT1", label: "login" });
  t.do({ kind: "link", board: "connexion", src: "CT1", dst: "DB1", label: "lire le compte" });
  expect(t.board().elements.map((e) => e.id)).toEqual(["P1", "CT1", "DB1", "M1", "M2"]);
});

test("a participant may send a message to itself: a loop", () => {
  const t = table(SIGN_IN);
  t.do({ kind: "link", board: "connexion", src: "CT1", dst: "CT1", label: "vérifier" });
  expect(edges(t)).toEqual(["CT1>M1", "M1>CT1"]);
});

test("one undo takes the message and its two links back", () => {
  const t = table(SIGN_IN);
  t.do({ kind: "link", board: "connexion", src: "P1", dst: "CT1", label: "login" });
  t.do({ kind: "undo", board: "connexion" });
  expect(t.board().elements.map((e) => e.id)).toEqual(["P1", "CT1", "DB1"]);
  expect(t.board().edges).toEqual([]);
});

test("a link with a message at one end stays a link: the way to link a message or a return by hand", () => {
  const t = table(`${SIGN_IN}add return "jeton"`);
  t.do({ kind: "link", board: "connexion", src: "CT1", dst: "RT1" });
  t.do({ kind: "link", board: "connexion", src: "RT1", dst: "P1" });
  expect(edges(t)).toEqual(["CT1>RT1", "RT1>P1"]);
  expect(t.board().elements.some((e) => e.type === "message")).toBe(false);
});

test("in a batch, the message takes a name the lines after it use", () => {
  const t = table(`${SIGN_IN}link P1 CT1 "login" --alias login\ndetail @login "Courriel et mot de passe"`);
  expect(t.board().elements.find((e) => e.id === "M1")?.detail).toBe("Courriel et mot de passe");
});

test("elsewhere a link is a link, and a card still cannot link to itself", () => {
  const t = table('board new "Flux" --format flow --id flux\nadd action "Payer"\nadd action "Livrer"');
  t.do({ kind: "link", board: "flux", src: "F1", dst: "F2" });
  expect(t.board().elements.length).toBe(2);
  expect(() => t.do({ kind: "link", board: "flux", src: "F1", dst: "F1" })).toThrow(CommandError);
});

test("a message has a name and a direction; only a message takes an alias", () => {
  const t = table(SIGN_IN);
  const link = (more: Record<string, unknown>) => () =>
    t.do({ kind: "link", board: "connexion", src: "P1", dst: "CT1", ...more });
  expect(link({})).toThrow("a message needs its name");
  expect(link({ label: "sync", undirected: true })).toThrow("it has a direction");
  t.script('add return "jeton"');
  expect(() => t.do({ kind: "link", board: "connexion", src: "CT1", dst: "RT1", alias: "r" })).toThrow(
    "--alias names a message",
  );
  expect(t.board().elements.length).toBe(4);
});

test("each link between two participants is a message of its own: the same call twice is two messages", () => {
  const t = table(SIGN_IN);
  t.do({ kind: "link", board: "connexion", src: "CT1", dst: "DB1", label: "lire" });
  t.do({ kind: "link", board: "connexion", src: "CT1", dst: "DB1", label: "lire" });
  expect(
    t
      .board()
      .elements.filter((e) => e.type === "message")
      .map((e) => e.id),
  ).toEqual(["M1", "M2"]);
});

test("a link laid between two participants before messages were links is named again, not made a message", () => {
  const t = table(SIGN_IN);
  // As the journal of a board from before (T583) has it: the two participants linked directly.
  t.board().edges.push({ src: "P1", dst: "CT1", by: "agent" });
  t.do({ kind: "link", board: "connexion", src: "P1", dst: "CT1", label: "appelle" });
  expect(edges(t)).toEqual(["P1>CT1:appelle"]);
  expect(t.board().elements.length).toBe(3);
});

test("a link drawn in the page between two participants is born a message, named by its kind (T599)", () => {
  const t = table(SIGN_IN);
  const format = findFormat("sequence");
  if (!format) throw new Error("no sequence");
  expect(drawnMessageName(t.board(), format, { src: "P1", dst: "CT1" }, "fr")).toBe("message");
  t.do({ kind: "link", board: "connexion", src: "P1", dst: "CT1", label: "login" });
  // A link to a message, or one laid already, stays a link.
  expect(drawnMessageName(t.board(), format, { src: "CT1", dst: "M1" }, "en")).toBeUndefined();
  t.do({ kind: "link", board: "connexion", src: "CT1", dst: "DB1", label: "lire" });
  expect(drawnMessageName(t.board(), format, { src: "DB1", dst: "CT1" }, "en")).toBe("message");
});
