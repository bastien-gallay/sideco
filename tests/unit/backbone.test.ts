/**
 * A story map keeps its backbone in sight: once the activities have scrolled
 * under the step numbers, each step says there which activity and which task it
 * belongs to.
 */
import { describe, expect, test } from "bun:test";
import { layoutBoard } from "../../src/domain/layout/index.ts";
import { activityHead, bandMarkup } from "../../src/domain/render/svg.ts";
import { ORDERING, table } from "../support.ts";

const MAP = `
board new "Carte" --format story-map --id carte
add activity "Trouver un livre" --col 1
add task "Chercher par titre" --col 1
add task "Parcourir les rayons de la bibliothèque municipale" --col 2
add activity "Emprunter" --col 3
add story "Recherche plein texte" --col 1
`;

const steps = (script: string) => layoutBoard(table(script).board()).bands.filter((b) => b.kind === "step");

describe("the steps of a story map", () => {
  test("carry their own task: the activity is said once over its steps (S499, T680)", () => {
    expect(steps(MAP).map((b) => b.caption)).toEqual([
      ["Chercher par titre"],
      ["Parcourir les rayons de l…"],
      [""],
      [""],
    ]);
  });

  test("an activity's head says its name once, between its bounds, with its tally and its chevron (S499, T680)", () => {
    const scene = layoutBoard(table(MAP).board());
    const finding = scene.bands.find((b) => b.kind === "activity" && b.label === "Trouver un livre");
    if (!finding) throw new Error("no activity");
    const head = activityHead({ ...finding, folded: false, foldSaid: "Fold Trouver un livre" });
    expect(head).toContain(`<g class="heads-activity" data-x="${finding.x}" data-w="${finding.w}">`);
    expect(head).toContain(`<rect class="heads-activity-span" x="${finding.x}"`);
    expect(head).toContain(`width="${finding.w}"`);
    expect(head.match(/>Trouver un livre</g)?.length).toBe(1);
    expect(head).toContain(`class="heads-activity-tally"`);
    // Its chevron folds the activity as the band's does; the keyboard keeps to the band's own.
    expect(head).toContain(`class="heads-activity-fold" data-fold="${finding.id}"`);
    expect(head).not.toContain("lane-fold");
    expect(head).toContain(`tabindex="-1"`);
    expect(head).toContain(`aria-hidden="true"`);
    // One step wide, its name keeps the room a caption has: the tally gives way, the band still says it (T680).
    const narrow = activityHead({ ...finding, w: 168, folded: false, tally: "3 faites / 14" });
    expect(narrow).toContain(">Trouver un livre</text>");
    expect(narrow).not.toContain("heads-activity-tally");
    // Its name read as a caption's: spaces and line breaks said as one space.
    expect(activityHead({ ...finding, label: "Trouver\nun  livre" })).toContain(">Trouver un livre</text>");
    // Where no reader folds, no chevron.
    expect(activityHead({ ...finding, folded: undefined })).not.toContain("data-fold");
  });

  test("say where the backbone ends: past it, the page shows the captions", () => {
    const scene = layoutBoard(table(MAP).board());
    const activities = scene.bands.find((b) => b.kind === "row" && b.id === "activity");
    expect(scene.backbone).toBe((activities?.y ?? 0) + (activities?.h ?? 0));
  });

  test("are drawn with the captions hidden, and on another timeline, without any", () => {
    const first = steps(MAP)[0];
    if (!first) throw new Error("no step");
    expect(bandMarkup(first)).toContain(`<text class="step-caption" data-col="1"`);
    expect(bandMarkup(first)).toContain(">Chercher par titre</text>");
    expect(steps(ORDERING).every((b) => b.caption === undefined)).toBe(true);
    expect(layoutBoard(table(ORDERING).board()).backbone).toBeUndefined();
  });
});
