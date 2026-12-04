/**
 * What is typed in the Notes tab is kept per board and discussion, in the
 * tab's session too, so it outlives a reload (T448).
 */
import { expect, test } from "bun:test";
import { Drafts } from "../../src/web/drafts.ts";

/** The tab's sessionStorage, as a Map. */
function session(): Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length"> {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    key: (i) => [...items.keys()][i] ?? null,
    get length() {
      return items.size;
    },
  };
}

test("a draft outlives the page that typed it, in the same tab", () => {
  const tab = session();
  new Drafts(tab).set("fil", "N1", "Non, attends");
  const reloaded = new Drafts(tab);
  expect(reloaded.get("fil", "N1")).toBe("Non, attends");
  expect(reloaded.get("fil", "N2")).toBe("");
});

test("a draft sent or emptied is forgotten, there too", () => {
  const tab = session();
  const drafts = new Drafts(tab);
  drafts.set("fil", "N1", "Oui");
  drafts.set("fil", "N2", "Peut-être");
  drafts.delete("fil", "N1");
  drafts.set("fil", "N2", "");
  expect(tab.length).toBe(0);
});

test("a storage that refuses leaves the draft in memory", () => {
  const refusing = {
    ...session(),
    setItem: () => {
      throw new Error("quota");
    },
  };
  const drafts = new Drafts(refusing);
  drafts.set("fil", "N1", "Gardé ici");
  expect(drafts.get("fil", "N1")).toBe("Gardé ici");
});
