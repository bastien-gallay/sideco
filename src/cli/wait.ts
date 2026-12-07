/** `sideco wait`: listens for the human's hand-over, and says what came. */
import { listen, type Server } from "./client.ts";

/** What `sideco wait` prints: the human's hand-over, or that none came. */
export async function waitForTurn(
  _root: string,
  server: Server,
  session: string,
  seconds: number,
): Promise<string> {
  const waited = await listen(server, session, seconds * 1000);
  return waited.outcome === "passed"
    ? waited.text
    : `no hand-over yet (${waited.outcome}); run \`sideco wait\` again to keep listening`;
}
