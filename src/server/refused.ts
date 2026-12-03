/**
 * A project that cannot be opened until the user acts: its journal is held by
 * another companion, or holds a line to mend. The companion answers it with
 * 409, the command line says it in one line.
 */
export class Refused extends Error {
  override name = "Refused";
}
