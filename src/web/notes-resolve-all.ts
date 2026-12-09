/**
 * The button of the Notes tab that closes every open thread of a board at once, as on an archive (T618):
 * one gesture, which one Undo takes back; once kept, it says how many it closed.
 */
import type { Locale } from "../domain/i18n.ts";
import { h } from "./dom.ts";
import { locale } from "./locale.ts";
import { send } from "./store.ts";

const WORDS: Record<Locale, { resolveAll: (n: number) => string; resolvedAll: (n: number) => string }> = {
  en: {
    resolveAll: (n) => `Resolve all ${n}`,
    resolvedAll: (n) => `${n} threads resolved: Undo opens them again`,
  },
  fr: {
    resolveAll: (n) => `Résoudre les ${n}`,
    resolvedAll: (n) => `${n} fils résolus : Annuler les rouvre`,
  },
};
const w = WORDS[locale];

/** The button for the `count` open threads of `board`; `say` tells the reader once they are closed. */
export function resolveAllButton(board: string, count: number, say: (text: string) => void): HTMLElement {
  const resolving = async (): Promise<void> => {
    if (await send({ kind: "resolve-all", board })) say(w.resolvedAll(count));
  };
  return h(
    "button",
    { type: "button", class: "quiet resolve-all", onclick: () => void resolving() },
    w.resolveAll(count),
  );
}
