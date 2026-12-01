import { expect, test } from "bun:test";
import { spaceChoices, spaceOf } from "../../src/domain/links.ts";

test("a page knows its project from its path, /w/<id>/ (T313)", () => {
  expect(spaceOf("/w/sideco-6319ea/")).toBe("sideco-6319ea");
  expect(spaceOf("/")).toBeUndefined();
  expect(spaceOf("/w/sideco-6319ea")).toBeUndefined();
});

test("the project picker names each project by its folder, and offers nothing for one alone (T313)", () => {
  const shop = { id: "shop-1", root: "/Users/me/Dev/shop", open: true };
  const blog = { id: "blog-2", root: "/Users/me/blog/", open: false };
  expect(spaceChoices([shop])).toEqual([]);
  expect(spaceChoices([shop, blog]).map((c) => c.name)).toEqual(["shop", "blog"]);
  expect(spaceChoices([shop, blog])[1]).toMatchObject({ id: "blog-2", root: "/Users/me/blog/", open: false });
});
