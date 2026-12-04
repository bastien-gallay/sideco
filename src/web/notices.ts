/**
 * What the page says on its own (T89). Briefly, at the bottom, to everyone: the
 * toast. Until it is resolved: an error, in a bar of its own. To a screen
 * reader only: what the eye already sees on the board. And all of it but the
 * last, kept at the head of the History tab, newest first, with what it offered
 * while that still holds (T356): the latest three, and the rest on asking. Its
 * words live here, in each language, as messages.ts is at its ceiling.
 */
import type { Locale } from "../domain/i18n.ts";
import type { Presence } from "../domain/presence.ts";
import { clock, h } from "./dom.ts";
import { locale } from "./locale.ts";
import { STALE_COMMAND, staleSaid, staleToShow } from "./stale-notice.ts";

/** The event the store raises on each word of the companion about itself: the notices read it (T430). */
export const PRESENCE_EVENT = "sideco:presence";

/**
 * Something to press beside what is said: it keeps the toast up longer. It can
 * be pressed, in the toast or the list, while `holds` says so and until taken.
 */
export type Offer = { label: string; run: () => void; holds?: () => boolean };

export interface Notices {
  /** The error bar and the toast, at the bottom of the page. */
  readonly bottom: HTMLDivElement;
  /** The live region only a screen reader hears. */
  readonly spoken: HTMLDivElement;
  /** The Notifications part of the History tab, hidden while nothing was said; and the count its tab button carries. */
  readonly panel: HTMLElement;
  readonly count: HTMLSpanElement;
  /** Says one thing, briefly, and keeps it. With an `offer`, it stays longer: there is something to press. */
  say(text: string, offer?: Offer): void;
  /** Tells a screen reader, and only it. The same words twice in a row are said twice. */
  speak(text: string): void;
  /** The error now, or none: shown until resolved or dismissed, kept once each time it comes. */
  showError(text: string | null): void;
  /** Repaints the list and takes back the offers that no longer hold. */
  paint(): void;
}

interface Said {
  /** When it was said, as ISO: the time's `datetime`, and its clock. */
  at: string;
  text: string;
  error: boolean;
  offer?: Offer;
  taken: boolean;
}

interface Words {
  dismiss: string;
  heading: string;
  all: (n: number) => string;
  fewer: string;
  copy: string;
  copied: string;
}

const WORDS: Record<Locale, Words> = {
  en: {
    dismiss: "Dismiss",
    heading: "Notifications",
    all: (n) => `Show all (${n})`,
    fewer: "Show fewer",
    copy: "Copy",
    copied: "Copied",
  },
  fr: {
    dismiss: "Fermer",
    heading: "Notifications",
    all: (n) => `Tout voir (${n})`,
    fewer: "Voir moins",
    copy: "Copier",
    copied: "Copié",
  },
};

/**
 * The bar that says the companion runs older code (T430): its words, the command
 * to copy, and Dismiss. Once a run: a run told, or dismissed, is not told again.
 */
function staleBar(w: Words, keep: (text: string) => void): HTMLDivElement {
  const bar = h("div", { class: "stale-bar", role: "status", hidden: true });
  const told = new Set<string>();
  window.addEventListener(PRESENCE_EVENT, (event) => {
    const presence = (event as CustomEvent<Presence>).detail;
    if (!staleToShow(presence, told)) return;
    told.add(presence.run);
    const said = staleSaid(presence.started, locale);
    const copy = h("button", { type: "button" }, w.copy);
    copy.onclick = () =>
      void navigator.clipboard?.writeText(STALE_COMMAND).then(
        () => (copy.textContent = w.copied),
        () => {},
      );
    const dismiss = h("button", { type: "button", onclick: () => (bar.hidden = true) }, w.dismiss);
    bar.replaceChildren(`${said} `, h("code", { class: "stale-command" }, STALE_COMMAND), copy, dismiss);
    bar.hidden = false;
    keep(`${said} ${STALE_COMMAND}`);
  });
  return bar;
}

const SHOWN_MS = 5000;
const OFFERED_MS = 10000;
/** ponytail: a page open for days keeps only the latest; the journal keeps the rest. */
const KEPT = 100;
/** Above the history, the latest few; the rest on asking. */
const LATEST = 3;

const holds = (said: Said): boolean => !!said.offer && !said.taken && (said.offer.holds?.() ?? true);

/** `onDismiss` runs when the reader closes the error bar. */
export function mountNotices(onDismiss: () => void): Notices {
  const w = WORDS[locale];
  const toast = h("div", { class: "toast", role: "alert", hidden: true });
  const errorBar = h("div", { class: "error-bar", role: "alert", hidden: true });
  const spoken = h("div", { class: "spoken", role: "status", "aria-live": "polite" });
  const list = h("ul", { class: "notices-list", id: "notices-list" });
  /** The reader asked for every notification, not the latest three. Kept while the page is open. */
  let all = false;
  const more = h("button", {
    type: "button",
    class: "quiet notices-more",
    "aria-controls": "notices-list",
    onclick: () => {
      all = !all;
      paint();
    },
  });
  const panel = h(
    "section",
    { class: "notices", "aria-labelledby": "notices-heading", hidden: true },
    h("h2", { class: "notices-heading", id: "notices-heading" }, w.heading),
    list,
    more,
  );
  const count = h("span", { class: "tab-count", hidden: true });
  const kept: Said[] = [];
  let inToast: Said | undefined;
  let unseen = 0;
  let error: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const take = (said: Said): void => {
    said.taken = true;
    if (inToast === said) toast.hidden = true;
    said.offer?.run();
    paint();
  };
  const button = (said: Said): HTMLButtonElement | false =>
    holds(said) && h("button", { type: "button", onclick: () => take(said) }, said.offer?.label ?? "");

  const keep = (said: Said): void => {
    kept.unshift(said);
    kept.length = Math.min(kept.length, KEPT);
    unseen++;
  };

  function paint(): void {
    if (inToast && !holds(inToast)) toast.querySelector("button")?.remove();
    // Shown first, so a notification said while History is open is seen at once.
    panel.hidden = kept.length === 0;
    if (panel.checkVisibility()) {
      // More unseen than the latest three: all are shown, so none is counted seen without being on screen.
      if (unseen > LATEST) all = true;
      unseen = 0;
    }
    count.hidden = unseen === 0;
    count.textContent = String(unseen);
    count.classList.toggle(
      "is-error",
      kept.slice(0, unseen).some((s) => s.error),
    );
    more.hidden = kept.length <= LATEST;
    more.textContent = all ? w.fewer : w.all(kept.length);
    more.setAttribute("aria-expanded", String(all));
    list.classList.toggle("is-all", all);
    list.replaceChildren(
      ...(all ? kept : kept.slice(0, LATEST)).map((said) =>
        h(
          "li",
          { class: said.error ? "notice is-error" : "notice" },
          // On the history's clock, 24 hours, so the two parts of the tab tell time alike.
          h("time", { datetime: said.at }, clock(said.at)),
          h("span", {}, said.text),
          button(said),
        ),
      ),
    );
  }

  const stale = staleBar(w, (text) => {
    keep({ at: new Date().toISOString(), text, error: false, taken: false });
    paint();
  });

  return {
    bottom: h("div", { class: "notices-bottom" }, stale, errorBar, toast),
    spoken,
    panel,
    count,
    paint,
    say(text, offer) {
      const said: Said = { at: new Date().toISOString(), text, error: false, offer, taken: false };
      keep(said);
      inToast = said;
      toast.replaceChildren(text);
      const offered = button(said);
      if (offered) toast.append(offered);
      toast.hidden = false;
      clearTimeout(timer);
      timer = setTimeout(() => (toast.hidden = true), offer ? OFFERED_MS : SHOWN_MS);
      paint();
    },
    speak(text) {
      // Emptied first, so the same words twice in a row are said twice.
      spoken.textContent = "";
      requestAnimationFrame(() => {
        spoken.textContent = text;
      });
    },
    showError(text) {
      if (text === error) return;
      error = text;
      errorBar.hidden = text === null;
      if (text === null) return;
      const dismiss = (): void => {
        errorBar.hidden = true;
        error = null;
        onDismiss();
      };
      errorBar.replaceChildren(text, h("button", { type: "button", onclick: dismiss }, w.dismiss));
      keep({ at: new Date().toISOString(), text, error: true, taken: false });
      paint();
    },
  };
}
