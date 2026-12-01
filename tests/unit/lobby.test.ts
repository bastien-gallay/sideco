import { expect, test } from "bun:test";
import { holderOf } from "../../src/server/lobby.ts";

const spaces = [
  { id: "shop-1", boards: ["backlog", "flow"] },
  { id: "blog-2", boards: ["backlog", "posts"] },
];

test("an old card link leads to the one project that holds its board (T313)", () => {
  expect(holderOf("#/b/posts/T3", spaces)).toBe("blog-2");
  expect(holderOf("#/b/flow", spaces)).toBe("shop-1");
});

test("a board two projects hold, or none, or no board at all, leaves the choice to the reader (T313)", () => {
  expect(holderOf("#/b/backlog/T3", spaces)).toBeUndefined();
  expect(holderOf("#/b/nowhere/T3", spaces)).toBeUndefined();
  expect(holderOf("#/boards", spaces)).toBeUndefined();
  expect(holderOf("", spaces)).toBeUndefined();
});
