/**
 * The page's word when its companion runs older code (T430, T394): once a run,
 * the time it started at in the reader's own clock, and the command to renew it.
 * The page restarts nothing: the companion serves other projects too.
 */
import { describe, expect, test } from "bun:test";
import { STALE_COMMAND, staleSaid, staleToShow } from "../../src/web/stale-notice.ts";

const presence = { listening: [], run: "r1", build: "b" };
const started = new Date(2026, 11, 4, 9, 5).toISOString();

describe("the notice of a companion on older code", () => {
  test("is shown once a run, while the presence says stale", () => {
    const shown = new Set<string>();
    expect(staleToShow(presence, shown)).toBe(false);
    expect(staleToShow({ ...presence, stale: true, started }, shown)).toBe(true);
    shown.add("r1");
    expect(staleToShow({ ...presence, stale: true, started }, shown)).toBe(false);
    // Started again, still on older code: said again.
    expect(staleToShow({ ...presence, run: "r2", stale: true, started }, shown)).toBe(true);
  });

  test("says when it started, in the reader's clock, and in their language", () => {
    expect(staleSaid(started, "en")).toBe(
      "The companion runs older code (started at 09:05). Starting it again stops the other projects it serves too: run",
    );
    expect(staleSaid(started, "fr")).toBe(
      "Le compagnon tourne sur un code plus ancien (démarré à 09:05). Le relancer arrête aussi les autres projets qu'il sert : lance",
    );
    expect(staleSaid(undefined, "en")).toStartWith("The companion runs older code. ");
  });

  test("gives the command to copy", () => {
    expect(STALE_COMMAND).toBe("sideco stop && sideco url");
  });
});
