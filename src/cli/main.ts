#!/usr/bin/env bun
/**
 * `sideco`'s entry point, the one bin/sideco and the binaries run: the command line itself is src/cli/run.ts.
 */
import { main } from "./run.ts";

if (import.meta.main) process.exit(await main(process.argv.slice(2)));
