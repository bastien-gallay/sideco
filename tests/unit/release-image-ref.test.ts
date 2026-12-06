/**
 * The release notes pin the image by a reference a host can pull (T532, S457):
 * the registry's name, then the digest of the index GHCR serves. Docker's
 * RepoDigests gave "sideco@sha256:…", the local name, which pulls nothing.
 *
 * The step's own script runs, as GitHub runs a `shell: bash` step, with docker
 * and gh standing in: docker answers the registry's digest, gh the release's body.
 */
import { afterAll, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ran } from "../ran.ts";

const WORKFLOW = readFileSync(
  join(import.meta.dir, "..", "..", ".github", "workflows", "release.yml"),
  "utf8",
);
// The runner's bash is 5; ${OWNER,,} needs 4 or later, which macOS's /bin/bash is not.
const BASH = Bun.which("bash") ?? "bash";
const DIR = mkdtempSync(join(tmpdir(), "release-image-"));
afterAll(() => rmSync(DIR, { recursive: true, force: true }));

/** The `run:` block of the step that pushes the image, unindented. */
function pushScript(): string {
  const step = WORKFLOW.slice(WORKFLOW.indexOf("- name: Push the image"));
  const lines = step.split("\n");
  const start = lines.findIndex((l) => l.trim() === "run: |") + 1;
  const next = lines.findIndex((l, i) => i > start && /^ {6}- /.test(l));
  const body = lines.slice(start, next === -1 ? undefined : next).filter((l) => l.trim() !== "");
  const first = body[0] ?? "";
  const indent = first.length - first.trimStart().length;
  return body.map((l) => l.slice(indent)).join("\n");
}

function stub(name: string, script: string) {
  const path = join(DIR, "bin", name);
  writeFileSync(path, `#!/bin/sh\n${script}\n`);
  chmodSync(path, 0o755);
}

async function release(view: string) {
  rmSync(join(DIR, "bin"), { recursive: true, force: true });
  rmSync(join(DIR, "edited.md"), { force: true });
  Bun.spawnSync(["mkdir", "-p", join(DIR, "bin")]);
  stub("docker", `case "$*" in "buildx imagetools inspect"*) echo sha256:abc ;; esac`);
  stub("gh", `case "$2" in view) ${view} ;; edit) cp "$5" "${DIR}/edited.md" ;; esac`);
  return ran([BASH, "--noprofile", "--norc", "-eo", "pipefail", "-c", pushScript()], {
    cwd: DIR,
    env: { PATH: `${join(DIR, "bin")}:/usr/bin:/bin`, OWNER: "Bastien-Gallay", TAG: "v0.5.0-rc.1" },
    deadlineMs: 10_000,
  });
}

test("the step is run by bash with pipefail, as the test runs it", () => {
  const step = WORKFLOW.slice(WORKFLOW.indexOf("- name: Push the image"));
  expect(step).toMatch(/\n {8}shell: bash\n/);
});

test("the notes pin the image by the registry's name and the digest it serves", async () => {
  const run = await release(`printf 'What changed.\\n\\n## Image\\n\\nsideco@sha256:old\\n'`);
  expect(run.code).toBe(0);
  const notes = readFileSync(join(DIR, "edited.md"), "utf8");
  expect(notes).toContain("What changed.");
  expect(notes).toContain("ghcr.io/bastien-gallay/sideco@sha256:abc");
  expect(notes).not.toContain("sha256:old");
});

test("a release the step cannot read stops it, its notes untouched", async () => {
  const run = await release("exit 1");
  expect(run.code).not.toBe(0);
  expect(existsSync(join(DIR, "edited.md"))).toBe(false);
});
