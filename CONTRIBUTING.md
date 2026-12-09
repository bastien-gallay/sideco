# Contributing to sideco

This page is the development cycle: how one card of the backlog becomes one
commit on `main`. How the code itself is written is in
[docs/coding-standards.md](docs/coding-standards.md); how the page's
accessibility is checked, in [docs/accessibility.md](docs/accessibility.md).

The project is built with itself: the backlog and this cycle are boards in
sideco, and whoever works on a card, human or agent, moves it there.

Everyone here follows the [code of conduct](CODE_OF_CONDUCT.md). A security
problem is reported privately, as [SECURITY.md](SECURITY.md) says, not in an
issue.

## The cycle

![The development cycle: card to Doing, read the code, tidy first if it helps, red test, simplest code that passes, checks until all green, simplify, code review, docs, commit, merge and push, card to Done, report.](docs/cycle.svg)

The figure is the `cycle-dev` board, exported with
`sideco export cycle-dev --format svg -o docs/cycle.svg --lang en`: change
the board, then export it again. The steps below are the same cycle, in
order.

1. **Card to Doing.** Take the card at the top of *To do*. Work in a git
   worktree of its own, never in the main clone: several sessions often work
   on the repository at once.

   ```bash
   git worktree add .claude/worktrees/<name> -b <name> origin/main
   ```

2. **Read the code it touches.** Often half the work: what the card asks for
   may already exist, missing only a word or a wire.
3. **Tidy first?** When the change would be easier in tidier code, tidy it in
   a commit of its own: no change of behaviour, tests unchanged and green.
4. **Red test.** Write the test before the code and see it fail, for the
   reason you expect. A behaviour the user sees gets an end-to-end test; a
   rule gets a unit test.
5. **Simplest code that passes.**
6. **Checks.** All of them, every time:

   ```bash
   bun run typecheck
   bun run lint
   bun run test
   bun test tests/e2e
   ```

   `bun run lint` runs Biome and markdownlint. Biome exits 0 with warnings:
   read their count, and leave it at 0. `bun install` also turns on a
   pre-commit hook (`.githooks/pre-commit`) that runs Biome on the staged
   files: an error blocks the commit, and its infos point at the long or
   tangled functions in what you touch.
7. **Simplify.** Read the diff: duplicates, names, and the
   [CUPID properties](docs/coding-standards.md#cupid).
8. **Code review.** A second reader, human or agent, who did not write it.
9. **Docs.** README, the guides and the agent skill, when the change shows
   there. The [PRD](docs/PRD.md) is a frozen history: it is not updated.
   Each card a commit cites between parentheses has its entry in the
   CHANGELOG's [Unreleased], unless a version already holds it; a card folded
   into another's entry is cited in it. `bun run check` names the cards cited
   since the last tag that have none, as a warning. A release is tagged once
   `bun run changelog --strict` finds none. Both read the clone's tags: the
   CI does not run them.
10. **Commit.** Stage the paths one by one. The message says what changed for
    the user, in the present tense, its first line a sentence. Never commit
    the workspace (`.sideco/`).
11. **Merge and push.** Rebase on `origin/main`, push the branch, wait for CI,
    then fast-forward `main` and remove the worktree:

    ```bash
    git merge --ff-only <name>
    git push origin main
    git worktree remove .claude/worktrees/<name>
    git branch -d <name>
    ```

    The CI tests a commit once: `main` moved forward to a commit its branch
    already had tested is not tested again, and its run says so.

    History is never rewritten on the remote: a branch that needs another
    push after a rebase is pushed under a new name.
12. **Card to Done.** Its detail says what was delivered, in which commit, and
    what is still open.

**Report.** The cycle ends on a report: the output of each command that
proves a claim, what was not verified, and what remains. "Done", "pushed" or
"green" is said only next to the output that shows it.

## Releasing

A version is prepared on a branch like any change, then tagged and published:

1. `bun scripts/bump-version.ts X.Y.Z` says the version in `package.json`,
   the plugin's two manifests and the README, makes [Unreleased] the
   section `[X.Y.Z]`, dated, and adds its link at the foot of the CHANGELOG.
   It refuses a version already there, or an empty [Unreleased].
2. Write the version's summary under its heading, in a few sentences.
3. `bun run changelog --strict` finds no card without its entry, then the
   cycle above: check, branch, CI, merge.
4. Tag the merged commit, annotated, and push the tag:
   `git tag -a vX.Y.Z -m "vX.Y.Z: …"`, `git push origin vX.Y.Z`.
5. Bastien publishes the release from the tag, its notes being the version's
   section of the CHANGELOG. The Binaries workflow then attaches the binaries
   and `SHA256SUMS`, pushes the image to ghcr.io and writes its digest in the
   notes, under "Image". He alone deploys that image on the public demo.
