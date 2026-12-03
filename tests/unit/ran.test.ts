import { expect, test } from "bun:test";
import { ran } from "../ran.ts";

test("a command that outlives its deadline is stopped, and the test is told which (T396)", async () => {
  const started = Date.now();
  await expect(ran(["sleep", "5"], { deadlineMs: 200 })).rejects.toThrow(
    "sleep 5 gave no answer within 0.2 s",
  );
  expect(Date.now() - started).toBeLessThan(2000);
});

test("a command that answers in time gives its code, its output and its errors", async () => {
  expect(await ran(["sh", "-c", "echo dit; echo erreur >&2; exit 3"], { deadlineMs: 5000 })).toEqual({
    code: 3,
    out: "dit",
    err: "erreur",
  });
});
