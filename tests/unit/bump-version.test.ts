/**
 * A release prepared by one command (T627): the version in each file that says it, [Unreleased] made the version's
 * section, dated, and its link at the foot of the CHANGELOG.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { bump, isAfter, SAYINGS, VERSION_FILES } from "../../scripts/bump-version.ts";
import { VERSION } from "../../src/version.ts";

const files = {
  "package.json": '{\n  "name": "sideco",\n  "version": "0.6.0",\n  "dependencies": { "x": "0.6.0" }\n}\n',
  ".claude-plugin/plugin.json": '{\n  "name": "sideco",\n  "version": "0.6.0",\n}\n',
  ".claude-plugin/marketplace.json":
    '{\n  "metadata": { "version": "0.6.0" },\n  "plugins": [{ "version": "0.6.0", }]\n}\n',
  "README.md": "> Early: version 0.6.0, for one person per workspace.\n",
  "CHANGELOG.md": `# Changelog

## [Unreleased]

### Added

- A check of the changelog (T626).

## [0.6.0] - 2026-12-09

- The coffee shop (T605).

[0.6.0]: https://github.com/bastien-gallay/sideco/releases/tag/v0.6.0
[0.5.0]: https://github.com/bastien-gallay/sideco/releases/tag/v0.5.0
`,
};

describe("a version bumped", () => {
  const out = bump(files, "0.7.0", "2026-12-20");

  test("is said by every file that says the version, and nothing else changes there", () => {
    expect(Object.keys(files).sort()).toEqual([...VERSION_FILES, "CHANGELOG.md"].sort());
    expect(out["package.json"]).toBe(
      files["package.json"].replace('"version": "0.6.0"', '"version": "0.7.0"'),
    );
    expect(out[".claude-plugin/marketplace.json"]).not.toContain("0.6.0");
    expect(out[".claude-plugin/plugin.json"]).toContain('"version": "0.7.0"');
    expect(out["README.md"]).toBe("> Early: version 0.7.0, for one person per workspace.\n");
  });

  test("makes [Unreleased] its section, dated, an empty [Unreleased] above it", () => {
    expect(out["CHANGELOG.md"]).toContain(
      "## [Unreleased]\n\n## [0.7.0] - 2026-12-20\n\n### Added\n\n- A check of the changelog (T626).",
    );
  });

  test("puts its link at the head of the links", () => {
    expect(out["CHANGELOG.md"]).toContain(
      "\n[0.7.0]: https://github.com/bastien-gallay/sideco/releases/tag/v0.7.0\n[0.6.0]: https://github.com/bastien-gallay/sideco/releases/tag/v0.6.0\n",
    );
  });
});

describe("a version refused", () => {
  test("is one that is not X.Y.Z", () => {
    expect(() => bump(files, "v0.7", "2026-12-20")).toThrow("X.Y.Z");
  });

  test("is one that does not come after the current one", () => {
    expect(() => bump(files, "0.5.1", "2026-12-20")).toThrow("does not come after 0.6.0");
  });

  test("is one dated otherwise than YYYY-MM-DD", () => {
    expect(() => bump(files, "0.7.0", "20261220")).toThrow("YYYY-MM-DD");
  });

  test("is one whose link the changelog already holds", () => {
    const linked = { ...files, "CHANGELOG.md": `${files["CHANGELOG.md"]}[0.7.0]: https://example.org\n` };
    expect(() => bump(linked, "0.7.0", "2026-12-20")).toThrow("already holds 0.7.0");
  });

  test("is one the changelog already holds", () => {
    expect(() => bump(files, "0.6.0", "2026-12-20")).toThrow("0.6.0");
  });

  test("is one with nothing in [Unreleased] to release", () => {
    const empty = {
      ...files,
      "CHANGELOG.md": files["CHANGELOG.md"].replace(/### Added\n\n- A check.*\n\n/, ""),
    };
    expect(() => bump(empty, "0.7.0", "2026-12-20")).toThrow("[Unreleased]");
    const headings = { ...files, "CHANGELOG.md": files["CHANGELOG.md"].replace(/- A check.*\n/, "") };
    expect(() => bump(headings, "0.7.0", "2026-12-20")).toThrow("[Unreleased]");
  });

  test("is one a file does not say the current version in", () => {
    expect(() => bump({ ...files, "README.md": "> Early.\n" }, "0.7.0", "2026-12-20")).toThrow("README.md");
  });
});

describe("a version after another", () => {
  test("is a greater X.Y.Z, by number", () => {
    expect([isAfter("0.10.0", "0.9.9"), isAfter("1.0.0", "0.60.0"), isAfter("0.6.0", "0.6.0")]).toEqual([
      true,
      true,
      false,
    ]);
  });

  test("is the same as a pre-release's", () => {
    expect([isAfter("0.5.0", "0.5.0-rc.6"), isAfter("0.4.9", "0.5.0-rc.6")]).toEqual([true, false]);
  });
});

describe("the repository", () => {
  test("says package.json's version in each file the bump rewrites, as the bump reads it", () => {
    for (const [file, saying] of Object.entries(SAYINGS)) {
      expect({ file, says: readFileSync(file, "utf8").includes(saying(VERSION)) }).toEqual({
        file,
        says: true,
      });
    }
  });
});
