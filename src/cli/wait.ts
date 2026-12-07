/**
 * `sideco wait`: listens for the human's hand-over, through a companion that
 * restarts (T547). The agent is told once that the companion is gone, on
 * stderr, and the listening goes on when it is back.
 */
import { findServer, type Listening, listen, type Server } from "./client.ts";

export const LOST =
  "sideco: the companion is out of reach; still listening, until it is back or the time is up";

/** Where it says the companion is gone, and how it rests: a test's own. */
interface Waiting {
  warn?: (line: string) => void;
  rest?: Listening["rest"];
}

/** What `sideco wait` prints: the human's hand-over, or that none came. */
export async function waitForTurn(
  root: string,
  server: Server,
  session: string,
  seconds: number,
  { warn = (line) => console.error(line), rest }: Waiting = {},
): Promise<string> {
  const waited = await listen(server, session, seconds * 1000, {
    rest,
    onLost: () => warn(LOST),
    relocate: () => findServer(root),
  });
  return waited.outcome === "passed"
    ? waited.text
    : `no hand-over yet (${waited.outcome}); run \`sideco wait\` again to keep listening`;
}
