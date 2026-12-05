import { describe, expect, test } from "bun:test";
import { companionsIn } from "../companions.ts";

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
