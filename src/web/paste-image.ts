/**
 * An image pasted in a field (T345): the companion keeps it beside the journal,
 * and `![](files/<hash>.<ext>)` takes its place at the caret, which the page shows
 * as the image. Only what Claude reads, 5 MB at most: a refusal is said, and
 * nothing is written. In the detail (T345), the message to Claude (T346), a note or a reply (T347).
 */
import { IMAGE_TYPES, MAX_IMAGE_BYTES } from "../domain/files-at.ts";
import { locale } from "./locale.ts";
import { PASTE_WORDS, whyNotKept } from "./paste-words.ts";

const KINDS = new Set<string>(Object.values(IMAGE_TYPES));

const words = PASTE_WORDS[locale];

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
    .then(async (response) => ({
      status: response.status,
      ...((await response.json()) as { path?: string }),
    }))
    .catch(() => ({ status: undefined, path: undefined }));
  if (!kept.path) return say(whyNotKept(kept.status, words));
  // A note's field is made again at each repaint (T347): its words go on in the one of the same name.
  // Only the one field of that name (`reply-N3`): two, or none named, and the image is cited nowhere.
  const same = field.name
    ? document.querySelectorAll<HTMLTextAreaElement>(`textarea[name="${CSS.escape(field.name)}"]`)
    : [];
  const now = field.isConnected ? field : same.length === 1 ? same[0] : undefined;
  // Saved, closed or given to another card meanwhile: the image stays kept, but cited nowhere unasked.
  if (!now || now.value !== typed) return;
  now.setRangeText(`![](${kept.path})`, from, to, "end");
  // Said as typed: the field keeps its draft, and grows.
  now.dispatchEvent(new Event("input", { bubbles: true }));
}

function base64Of(image: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(image);
  });
}
