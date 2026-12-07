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

let asked: Promise<KnownSpace[]> | undefined;
/** The projects the companion knows, asked once for the page: the picker and the boards' palette (T536) share it. */
export function knownSpaces(): Promise<KnownSpace[]> {
  asked ??= fetch("/api/spaces")
    .then((response) => response.json() as Promise<{ spaces?: KnownSpace[] }>)
    .then(({ spaces }) => spaces ?? [])
    // ponytail: a companion too old for /api/spaces, or restarting, leaves the picker hidden; asked again next time
    .catch(() => {
      asked = undefined;
      return [];
    });
  return asked;
}

/** Shows the picker once the projects are known, when there are two. */
async function loadSpaces(): Promise<void> {
  const current = spaceOf(location.pathname);
  if (!current) return;
  const choices = spaceChoices(await knownSpaces());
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
