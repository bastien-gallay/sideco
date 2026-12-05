import { describe, expect, test } from "bun:test";
import { companionsIn, endOfRun } from "../companions.ts";

const MAIN = "/repo/src/cli/main.ts";
const RUN = "/tmp/sideco-run-a";

describe("the companions a run of the tests counts as its own (T478)", () => {
  test("a companion of this checkout serving a project of this run is counted, with its project", () => {
    const listing = `  4242 /usr/local/bin/bun ${MAIN} serve --root ${RUN}/sideco-cli-x\n`;
    expect(companionsIn(listing, MAIN, RUN)).toEqual(new Map([[4242, `${RUN}/sideco-cli-x`]]));
  });

  test("one that another run started, at the same time from the same checkout, is left alone", () => {
    const listing = `  4243 /usr/local/bin/bun ${MAIN} serve --root /tmp/sideco-run-b/sideco-cli-y\n`;
    expect(companionsIn(listing, MAIN, RUN).size).toBe(0);
  });

  test("a run's folder is told from another whose name begins the same", () => {
    const listing = `  4244 /usr/local/bin/bun ${MAIN} serve --root ${RUN}b/sideco-cli-z\n`;
    expect(companionsIn(listing, MAIN, RUN).size).toBe(0);
  });

  test("a project is a folder under the run's, never the run's folder itself", () => {
    const listing = `  4248 /usr/local/bin/bun ${MAIN} serve --root ${RUN}\n`;
    expect(companionsIn(listing, MAIN, RUN).size).toBe(0);
  });

  test("another checkout's companions, and processes that are no companion, are not counted", () => {
    const listing = [
      `  4245 /usr/local/bin/bun /other/src/cli/main.ts serve --root ${RUN}/p`,
      `  4246 /usr/local/bin/bun ${MAIN} hook`,
      "  4247 /bin/zsh",
    ].join("\n");
    expect(companionsIn(listing, MAIN, RUN).size).toBe(0);
  });
});

describe("what a run leaves when it ends (T479)", () => {
  test("with no companion left, its folder goes and nothing is said", () => {
    const removed: string[] = [];
    expect(endOfRun(new Map(), RUN, (dir) => removed.push(dir))).toBeUndefined();
    expect(removed).toEqual([RUN]);
  });

  test("with a companion left, the folder stays, named with the companion, for whoever looks into it", () => {
    const removed: string[] = [];
    const said = endOfRun(new Map([[4242, `${RUN}/sideco-cli-x`]]), RUN, (dir) => removed.push(dir));
    expect(removed).toEqual([]);
    expect(said).toBe(
      `1 companion(s) outlived the tests that started them (now stopped):\n  4242 serving ${RUN}/sideco-cli-x\nthe run's folder is kept: ${RUN}`,
    );
  });
});
