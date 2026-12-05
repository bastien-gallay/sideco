/** The page hides the hand-over from a reader the companion says may not send the turn (T470). */
import { describe, expect, test } from "bun:test";
import { handsOver } from "../../src/web/hand-over-right.ts";

const answering = (body: unknown) => async (path: string) => {
  expect(path).toBe("api/reader");
  return Response.json(body);
};

describe("who hands over to Claude (T470)", () => {
  test("the companion's word decides", async () => {
    expect(await handsOver(answering({ handsOver: true }))).toBe(true);
    expect(await handsOver(answering({ handsOver: false }))).toBe(false);
  });

  test("a companion that does not say keeps the hand-over: the server still refuses", async () => {
    expect(await handsOver(answering({}))).toBe(true);
    expect(await handsOver(async () => new Response("not json"))).toBe(true);
    expect(await handsOver(async () => Promise.reject(new Error("offline")))).toBe(true);
  });
});
