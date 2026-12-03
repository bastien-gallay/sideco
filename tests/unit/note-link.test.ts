/**
 * A link to a note (T406): the page opens the discussion it belongs to, on its
 * card, open or closed; a note no longer there is said, the board shown.
 */
import { describe, expect, test } from "bun:test";
import { noteArrival } from "../../src/web/note-link.ts";
import { table } from "../support.ts";

const t = () =>
  table(
    'board new "Commande" --id commande\nadd event "Payée" --col 1\nnote "Qui paie ?" --on E1\nreply N1 "Le client"\nnote "Et le stock ?"',
  );

describe("where a link to a note lands", () => {
  test("on its card, at its discussion", () => {
    expect(noteArrival(t().board(), "N1")).toEqual({ id: "N1", thread: "N1", resolved: false, card: "E1" });
  });

  test("a reply opens the discussion it answers", () => {
    expect(noteArrival(t().board(), "N2")).toEqual({ id: "N2", thread: "N1", resolved: false, card: "E1" });
  });

  test("a note of the board alone opens with no card chosen", () => {
    expect(noteArrival(t().board(), "N3")).toEqual({ id: "N3", thread: "N3", resolved: false });
  });

  test("a closed discussion opens too, closed", () => {
    expect(noteArrival(t().script("resolve N1").board(), "N2")).toMatchObject({
      thread: "N1",
      resolved: true,
    });
  });

  test("a note not there: only its id, for the page to say so", () => {
    expect(noteArrival(t().board(), "N9")).toEqual({ id: "N9" });
  });
});
