/**
 * An image of a detail or a note, at the window's size on a click (T538):
 * shown small where it is cited, a capture is hard to read. Escape, or a click
 * on it, puts it back, and the keys return to the image. Nothing is made before
 * the first click, so markdown.ts stays readable without a document.
 */
import { asLocale, type Locale } from "../domain/i18n.ts";
import { h } from "./dom.ts";

const WORDS: Record<Locale, { open: string; shown: string }> = {
  en: { open: "Enlarge the image", shown: "The image, enlarged" },
  fr: { open: "Agrandir l'image", shown: "L'image agrandie" },
};

/** The page's words: its `lang`, which locale.ts sets, English by default. */
const words = () => WORDS[asLocale(document.documentElement.lang) ?? "en"];

let sheet: HTMLDialogElement | undefined;

function zoomSheet(): HTMLDialogElement {
  if (sheet) return sheet;
  const made = h("dialog", { class: "image-zoom", "aria-label": words().shown });
  made.addEventListener("click", () => made.close());
  // Escape is the dialog's own: the page would let go of the card under it too.
  made.addEventListener("keydown", (event) => {
    if (event.key === "Escape") event.stopPropagation();
  });
  made.addEventListener("close", () => made.replaceChildren());
  document.body.append(made);
  sheet = made;
  return made;
}

/** The image, as a button that shows it at the window's size. */
export function zoomable(image: HTMLImageElement): HTMLButtonElement {
  return h(
    "button",
    {
      type: "button",
      class: "image-open",
      "aria-label": words().open,
      onclick: () => enlarge(image),
    },
    image,
  );
}

function enlarge(image: HTMLImageElement): void {
  const shown = zoomSheet();
  shown.replaceChildren(h("img", { src: image.getAttribute("src") ?? "", alt: image.alt }));
  shown.showModal();
}
