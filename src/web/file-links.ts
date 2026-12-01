/**
 * A file of the repository named in a card's detail (T327): pressed, the
 * companion opens it with the system's own app. The page never reaches the
 * disk; a refusal (not tracked, would run) is said on the link itself.
 */
import type { Locale } from "../domain/i18n.ts";
import { locale } from "./locale.ts";

const WORDS: Record<Locale, { open: (path: string) => string; failed: string }> = {
  en: { open: (path) => `Open ${path} with its app`, failed: "The companion could not open it" },
  fr: { open: (path) => `Ouvrir ${path} avec son application`, failed: "Le compagnon n'a pas pu l'ouvrir" },
};
const words = WORDS[locale];

async function openFile(link: HTMLAnchorElement): Promise<void> {
  const path = link.dataset.path ?? "";
  try {
    const response = await fetch("api/open-file", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path }),
    });
    const answer = (await response.json()) as { opened?: boolean; error?: string };
    link.classList.toggle("is-refused", answer.opened !== true);
    link.title = answer.opened ? words.open(path) : (answer.error ?? words.failed);
  } catch {
    link.classList.add("is-refused");
    link.title = words.failed;
  }
}

document.addEventListener("click", (event) => {
  const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>("a.file-link");
  if (!link) return;
  event.preventDefault();
  void openFile(link);
});

// The link says what it does before it is pressed.
document.addEventListener("pointerover", (event) => {
  const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>("a.file-link");
  if (link && !link.title) link.title = words.open(link.dataset.path ?? "");
});
