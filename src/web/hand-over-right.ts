/**
 * Whether this reader hands over to Claude (T470): on this machine, always;
 * through a share's public host, its owner alone. The page asks once, and
 * hides what would send the turn from anyone else.
 */
import { askReader } from "./reader.ts";

/** What the companion says of this reader; a page it cannot ask keeps the hand-over, the server still decides. */
export async function handsOver(ask: (path: string) => Promise<Response> = fetch): Promise<boolean> {
  return (await askReader(ask)).handsOver;
}
