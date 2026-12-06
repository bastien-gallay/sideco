/** What the page says of a pasted image the companion did not keep (T345, T497). */
import { expect, test } from "bun:test";
import { PASTE_WORDS, whyNotKept } from "../../src/web/paste-words.ts";

test("the demo's refusal is said as such, any other failure as before", () => {
  expect(whyNotKept(403, PASTE_WORDS.fr)).toBe("La démo ne garde pas d'image");
  expect(whyNotKept(403, PASTE_WORDS.en)).toBe("The demo keeps no image");
  expect(whyNotKept(500, PASTE_WORDS.fr)).toBe("Le compagnon n'a pas pu garder l'image");
  expect(whyNotKept(undefined, PASTE_WORDS.en)).toBe("The companion could not keep the image");
});
