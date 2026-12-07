/** `sideco wait` through a companion that restarts (T547). */
import { expect, test } from "bun:test";
import type { Fetch } from "../../src/cli/client.ts";
import { LOST, waitForTurn } from "../../src/cli/wait.ts";

test("the agent is told once that the companion is gone, and hears the hand-over when it is back", async () => {
  const answers = ["timeout", "down", "passed"];
  const fetch = (async () => {
    const outcome = answers.shift() ?? "down";
    if (outcome === "down") throw new Error("connection refused");
    return Response.json({ outcome, text: outcome === "passed" ? "The human passed you the turn." : "" });
  }) as unknown as Fetch;
  const said: string[] = [];
  const server = { url: "http://127.0.0.1:1", fetch, links: "go" as const };
  // No pause for the test; the root names no workspace, so the companion stays the one given.
  const heard = await waitForTurn("/nowhere", server, "s1", 600, {
    warn: (line) => said.push(line),
    rest: async () => {},
  });
  expect(heard).toBe("The human passed you the turn.");
  expect(said).toEqual([LOST]);
});
