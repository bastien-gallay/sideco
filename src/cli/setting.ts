/**
 * An environment variable; set but empty counts as not set. When `SIDECO_X`
 * is absent, the `VICO_X` that hooks installed before the rename still export
 * stands in for it.
 */
export function readSetting(name: string, env: Record<string, string | undefined>): string | undefined {
  const value = name in env ? env[name] : env[name.replace(/^SIDECO_/, "VICO_")];
  return value || undefined;
}

/** The session a command speaks for: the one named, else the one the shell says, as the hooks set it. */
export const sessionGiven = (flags: ReadonlyMap<string, string>, env = process.env): string | undefined =>
  flags.get("session") ?? readSetting("SIDECO_SESSION", env);
