/**
 * An image pasted in a field (T345): the companion keeps it beside the journal,
 * and `![](files/<hash>.<ext>)` takes its place at the caret, which the page shows
 * as the image. Only what Claude reads, 5 MB at most: a refusal is said, and
 * nothing is written. The detail first; the message to Claude and the notes next.
 */
import { IMAGE_TYPES, MAX_IMAGE_BYTES } from "../domain/files-at.ts";
import type { Locale } from "../domain/i18n.ts";
import { locale } from "./locale.ts";

const KINDS = new Set<string>(Object.values(IMAGE_TYPES));

const WORDS: Record<Locale, { kind: string; size: string; failed: string }> = {
  en: {
    kind: "Only a PNG, JPEG, GIF or WebP image can be pasted",
    size: "An image is 5 MB at most",
    failed: "The companion could not keep the image",
  },
  fr: {
    kind: "Seule une image PNG, JPEG, GIF ou WebP peut être collée",
    size: "Une image fait 5 Mo au plus",
    failed: "Le compagnon n'a pas pu garder l'image",
  },
};
const words = WORDS[locale];

/** The field takes a pasted image; `say` tells why one is refused. */
export function pasteImages(field: HTMLTextAreaElement, say: (text: string) => void): HTMLTextAreaElement {
  field.addEventListener("paste", (event) => {
    const image = [...(event.clipboardData?.files ?? [])].find((file) => file.type.startsWith("image/"));
    if (!image) return;
    event.preventDefault();
    void keep(field, image, say);
  });
  return field;
}

async function keep(field: HTMLTextAreaElement, image: File, say: (text: string) => void): Promise<void> {
  if (!KINDS.has(image.type)) return say(words.kind);
  if (image.size > MAX_IMAGE_BYTES) return say(words.size);
  // Where it was pasted, and the words around it, kept while the bytes travel.
  const [from, to, typed] = [field.selectionStart, field.selectionEnd, field.value];
  const kept = await base64Of(image)
    .then((base64) =>
      fetch("api/files", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ base64 }),
      }),
    )
    .then((response) => response.json() as Promise<{ path?: string }>)
    .catch(() => ({ path: undefined }));
  if (!kept.path) return say(words.failed);
  // Saved, closed or given to another card meanwhile: the image stays kept, but cited nowhere unasked.
  if (!field.isConnected || field.value !== typed) return;
  field.setRangeText(`![](${kept.path})`, from, to, "end");
  // Said as typed: the field keeps its draft, and grows.
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

function base64Of(image: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(image);
  });
}
