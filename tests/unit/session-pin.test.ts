/**
 * A session keeps the workspace it began in (T546): a `cd` to a folder of no
 * workspace, or of another, does not take its hooks there, and its turns end.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sessionRoot, unpin } from "../../src/cli/session-pin.ts";

const SESSION = "5f0c6a7e-1b2c-4d5e-8f90-a1b2c3d4e5f6";

function places() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "sideco-pin-")));
  const home = join(base, "home");
  const project = join(base, "project");
  const other = join(base, "other");
  const elsewhere = join(base, "elsewhere");
  for (const dir of [home, join(project, ".sideco"), join(other, ".sideco"), elsewhere])
    mkdirSync(dir, { recursive: true });
  return { home, project, other, elsewhere };
}

describe("the workspace of a session (T546)", () => {
  test("a cd out of the project, to no workspace or to another, keeps the session's", () => {
    const { home, project, other, elsewhere } = places();
    expect(sessionRoot(SESSION, project, true, home)).toBe(project);
    expect(sessionRoot(SESSION, elsewhere, false, home)).toBe(project);
    expect(sessionRoot(SESSION, other, false, home)).toBe(project);
  });

  test("a session first heard of mid-way is pinned where it is then: one already running when the companion was updated", () => {
    const { home, project, elsewhere } = places();
    expect(sessionRoot(SESSION, project, false, home)).toBe(project);
    expect(sessionRoot(SESSION, elsewhere, false, home)).toBe(project);
  });

  test("started again in another workspace, by a resume, the session goes with it; started where there is none, it keeps its own", () => {
    const { home, project, other, elsewhere } = places();
    sessionRoot(SESSION, project, true, home);
    expect(sessionRoot(SESSION, elsewhere, true, home)).toBe(project);
    expect(sessionRoot(SESSION, other, true, home)).toBe(other);
    expect(sessionRoot(SESSION, elsewhere, false, home)).toBe(other);
  });

  test("ended, the session lets go; an id that is not one pins nothing", () => {
    const { home, project, elsewhere } = places();
    sessionRoot(SESSION, project, true, home);
    unpin(SESSION, home);
    expect(sessionRoot(SESSION, elsewhere, false, home)).toBeUndefined();
    expect(sessionRoot("../../x", project, true, home)).toBe(project);
    expect(sessionRoot("../../x", elsewhere, false, home)).toBeUndefined();
  });
});
