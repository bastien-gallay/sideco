/**
 * A page past its welcome (src/web/first-steps.ts): the pictures, the film and the tests show a session at work, not
 * a first visit. Set before the page loads, on a page or on every page of a context.
 */
import type { BrowserContext, Page } from "playwright-core";
import { WELCOMED } from "../src/web/welcomed-key.ts";

export async function pastWelcome(target: Page | BrowserContext): Promise<void> {
  await target.addInitScript((key: string) => {
    try {
      localStorage.setItem(key, "1");
    } catch {
      // about:blank, before a stage is written, keeps no storage.
    }
  }, WELCOMED);
}
