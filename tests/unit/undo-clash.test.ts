/**
 * Whether two writes clash, said without cutting the keys apart (T555): the replay checked every way back of
 * the other authors at each event, and cutting their keys took half its time. The answer must not change.
 */
import { describe, expect, test } from "bun:test";
import { clash } from "../../src/domain/undo.ts";

/** The rule as it was written before T555, kept here as the reference. */
function before(mine: string, theirs: string): boolean {
  if (mine === theirs) return true;
  const [a, b] = [mine, theirs].map((key) => key.split("."));
  if (a?.length === 2 && b?.length === 2) return a[0] === b[0] && (a[1] === "*" || b[1] === "*");
  const [whole, link] = theirs.endsWith(".*") ? [theirs, mine] : [mine, theirs];
  return whole.endsWith(".*") && link.split(">").includes(whole.slice(0, -2));
}

/** Keys as `writes` makes them, and the awkward ones: a label with dots, an id inside another, no dot at all. */
const KEYS = [
  "title",
  "columns",
  "E1.*",
  "E1.label",
  "E1.place",
  "E12.*",
  "E1.label:type:bug",
  "E1.label:version:0.5.0",
  "E1>E2",
  "E2>E1",
  "E12>E2",
  "E1>E12",
  "E3>E4",
  "col:2.*",
  "col:2.holds:E1",
  "lane:todo.*",
  "lane:todo.holds:E1",
  "lane:a.b.*",
  "thread:N1.*",
  "thread:N1.replies",
  "thread:N1.closed",
  "E1.",
  ".*",
  "*",
  "",
];

describe("two writes clash as they did before T555", () => {
  test("for every pair of keys, both ways", () => {
    const differ = KEYS.flatMap((mine) =>
      KEYS.filter((theirs) => clash(mine, theirs) !== before(mine, theirs)).map(
        (theirs) => `${mine} | ${theirs}`,
      ),
    );
    expect(differ).toEqual([]);
  });
});
