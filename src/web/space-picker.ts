/**
 * One page for every project (T313): beside the name, a picker of the projects
 * the companion knows. Choosing one opens its page, served under `/w/<id>/`; a
 * project not open yet opens as it is asked for. Hidden while there is only one.
 * It puts itself after the name, as main.ts is at its ceiling.
 */
import type { Locale } from "../domain/i18n.ts";
import { type KnownSpace, spaceChoices, spaceOf } from "../domain/links.ts";
import { h } from "./dom.ts";
import { locale } from "./locale.ts";

const WORDS: Record<Locale, { label: string; closed: string }> = {
  en: { label: "Project", closed: "not open" },
  fr: { label: "Projet", closed: "pas ouvert" },
};
const words = WORDS[locale];

const spacePicker = h("select", {
  class: "space-picker",
  name: "space",
  hidden: true,
  "aria-label": words.label,
  title: words.label,
  onchange: (event: Event) => location.assign(`/w/${(event.target as HTMLSelectElement).value}/`),
});

/** Asks the companion which projects it knows, once: the picker shows when there are two. */
async function loadSpaces(): Promise<void> {
  const current = spaceOf(location.pathname);
  if (!current) return;
  let spaces: KnownSpace[];
  try {
    spaces = ((await (await fetch("/api/spaces")).json()) as { spaces?: KnownSpace[] }).spaces ?? [];
  } catch {
    return; // ponytail: a companion too old for /api/spaces leaves the picker hidden
  }
  const choices = spaceChoices(spaces);
  spacePicker.replaceChildren(
    ...choices.map((c) =>
      h(
        "option",
        { value: c.id, title: c.root, selected: c.id === current },
        c.open ? c.name : `${c.name} (${words.closed})`,
      ),
    ),
  );
  spacePicker.hidden = choices.length === 0;
  if (!spacePicker.isConnected) document.querySelector(".brand")?.after(spacePicker);
}

void loadSpaces();
