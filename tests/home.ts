/**
 * Preloaded by `bun test`: what the tests make goes to a folder of this run's own, never to ~/.sideco.
 * It is TMPDIR for the run, so every folder a test makes with `tmpdir()` lands in it, and the companions
 * this run starts serve projects under it: tests/companions.ts tells them from another run's by that (T478).
 */
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** This run's folder. */
export const RUN = realpathSync(mkdtempSync(join(tmpdir(), "sideco-run-")));
process.env.TMPDIR = RUN;
process.env.SIDECO_HOME = realpathSync(mkdtempSync(join(RUN, "sideco-home-")));
