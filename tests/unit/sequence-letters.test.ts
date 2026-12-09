import { expect, test } from "bun:test";
import { FORMATS, findFormat } from "../../src/domain/formats.ts";

/**
 * The sequence's letters (S371, T582; O2 of S472, D43, D47): its participants are the kinds C4 has, under their
 * ids and letters; the message takes the single letter M, cited in number; the return, a kind of its own (N331),
 * takes two, RT (N728).
 */
test("a sequence takes C4's people and systems as participants, M for a message and RT for a return", () => {
  const sequence = findFormat("sequence");
  expect(Object.fromEntries((sequence?.types ?? []).map((t) => [t.id, t.prefix]))).toEqual({
    person: "P",
    system: "Y",
    container: "CT",
    database: "DB",
    external: "X",
    message: "M",
    return: "RT",
  });
  expect(sequence?.layout).toBe("sequence");
  expect(sequence?.types.filter((t) => t.arrow).map((t) => [t.id, t.arrow])).toEqual([
    ["message", "solid"],
    ["return", "dashed"],
  ]);
});

test("a participant is the same kind on a sequence as on a C4 diagram: a card keeps what it is between them", () => {
  const container = findFormat("c4-container");
  for (const kind of ["person", "system", "container", "database", "external"]) {
    const here = findFormat("sequence")?.types.find((t) => t.id === kind);
    expect(here?.prefix).toBe(container?.types.find((t) => t.id === kind)?.prefix);
  }
  expect(
    FORMATS.filter((f) => f.types.some((t) => t.prefix === "M" || t.prefix === "RT")).map((f) => f.id),
  ).toEqual(["sequence"]);
});
