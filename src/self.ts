/**
 * Which Sideco runs, and how it calls itself (S49, T447): from the sources, Bun
 * runs src/cli/main.ts and a session calls bin/sideco; from one binary, built by
 * scripts/build-binaries.ts, the binary calls itself. That script alone sets
 * SIDECO_BINARY, so a binary is never guessed from where Bun keeps its files.
 */
import { existsSync } from "node:fs";
import { dirname, join, sep } from "node:path";

declare const SIDECO_BINARY: boolean | undefined;

export interface Self {
  /** Built by scripts/build-binaries.ts. */
  binary: boolean;
  execPath: string;
}

const HERE: Self = { binary: typeof SIDECO_BINARY !== "undefined", execPath: process.execPath };

/** The repository, or the plugin's copy of it, when Sideco runs from its sources. */
const SOURCES = join(import.meta.dir, "..");

/** Whether this Sideco is one binary. */
export const isBinary = (self: Self = HERE): boolean => self.binary;

/** The command line that runs Sideco with these arguments: the binary itself, or Bun and the entry point. */
export function selfCommand(args: readonly string[], self: Self = HERE): string[] {
  return self.binary
    ? [self.execPath, ...args]
    : [self.execPath, join(SOURCES, "src", "cli", "main.ts"), ...args];
}

/** The folder of the `sideco` a session calls by name: the binary's, or the sources' bin/. */
export function selfDir(self: Self = HERE): string {
  return self.binary ? dirname(self.execPath) : join(SOURCES, "bin");
}

/** What tells whether this Sideco's code changed since it started: the binary, or the sources' src/. */
export const selfCode = (self: Self = HERE): string => (self.binary ? self.execPath : join(SOURCES, "src"));

/**
 * The binary the status line should call. An installed plugin runs from a copy named
 * by its version, gone at the next update; the marketplace's clone stays, and is updated with it.
 */
export function stableBin(root: string, exists: (path: string) => boolean = existsSync): string {
  const own = join(root, "bin", "sideco");
  const cached = root.split(sep);
  const at = cached.lastIndexOf("cache");
  if (at < 1 || cached[at - 1] !== "plugins" || cached.length !== at + 4) return own;
  const marketplace = [
    ...cached.slice(0, at),
    "marketplaces",
    cached[at + 1] as string,
    "bin",
    "sideco",
  ].join(sep);
  return exists(marketplace) ? marketplace : own;
}

/** The `sideco` a status line or agy calls: the binary itself, or the sources' launcher that outlives an update. */
export const ownBin = (self: Self = HERE): string => (self.binary ? self.execPath : stableBin(SOURCES));
